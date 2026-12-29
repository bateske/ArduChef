import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {buildCart,readHex} from '../tools/cart-build.mjs'
import {inspectCart,cartLayout} from '../web/cart.js'
import {packBook,tiers,unpackBook} from '../web/codec.js'
import {prepareInstall,writeInstall} from '../web/install.js'

const bytes=16*1024*1024, block=65536
const sha=a=>createHash('sha256').update(a).digest('hex')
const put=(a,i,v)=>{a[i]=v>>8;a[i+1]=v}
const game=new Uint8Array(900).fill(83)
game.set([12,148,21,0])
function book(tier,title='Peaches'){
  return packBook([{title,ingredients:['1 peach'],steps:['Slice.']}],tier).bytes
}
async function cart(tier=tiers[0],title){
  return buildCart(game,book(tier,title),new Uint8Array(tier.saveBytes).fill(255))
}
// Test without requiring a compiler or prebuilt binary.
function classic(){
  const app=Buffer.concat([game,book({capacity:512})])
  let hex=''
  for(let i=0;i<app.length;i+=16){
    const part=app.subarray(i,i+16)
    const row=Buffer.from([part.length,i>>8,i&255,0,...part,0])
    row[row.length-1]=-row.reduce((x,y)=>x+y,0)
    hex+=':'+row.toString('hex')+'\n'
  }
  return hex+':00000001FF\n'
}

// Commands are interpreted by the simulated board, including word vs byte
// addressing, real erase units, fragmented replies and a shared port lock.
function mock(fx=true){
  const dev={
    name:fx?'ARDUBOY':'CATERIN',version:fx?'21':'10',signature:[135,149,30],
    flash:fx?new Uint8Array(bytes).fill(255):new Uint8Array(32768).fill(0x64),
    eeprom:new Uint8Array(1024).fill(11), jedec:[239,64,24],
    opens:0, closes:0, evidence:[], writes:[], exit:false, damaged:false
  }
  dev.serial={async requestPort({filters}){
    assert.ok(filters.some(f=>f.usbVendorId===0x2341 && f.usbProductId===0x36))
    assert.ok(!filters.some(f=>f.usbProductId===0x8036))
    let stream, address, sending=0
    function reply(data){
      stream.enqueue(data.slice(0,1))
      if(data.length>1)stream.enqueue(data.slice(1))
    }
    const ack=()=>reply(Uint8Array.of(13))
    function addr(type){
      if(type===69)return address
      assert.equal(type,fx?67:70)
      return fx?address*256:address*2
    }
    return {
      async open({baudRate}){assert.equal(baudRate,57600);dev.opens++},
      async close(){assert.ok(!this.readable.locked && !this.writable.locked);dev.closes++},
      readable:new ReadableStream({start(controller){stream=controller}}),
      writable:new WritableStream({write(a){
        if(sending){
          const pos=addr(sending)
          assert.equal(a.length,fx?block:128)
          assert.ok(pos+a.length<=(fx?bytes:28672))
          assert.equal(pos%a.length,0)
          dev.flash.set(a,pos)
          dev.writes.push(pos)
          if(dev.damaged)dev.flash[pos]^=1
          if(dev.disconnect){stream.close();return}
          sending=0
          return ack()
        }
        const cmd=String.fromCharCode(a[0])
        dev.evidence.push(cmd)
        switch(cmd){
          case 'S':return reply(Buffer.from(dev.name))
          case 'V':return reply(Buffer.from(dev.version))
          case 's':return reply(Uint8Array.from(dev.signature))
          case 'b':return reply(Uint8Array.of(89,0,128))
          case 'j':assert.ok(fx);return reply(Uint8Array.from(dev.jedec))
          case 'x':assert.ok(fx);dev.led=a[1];return ack()
          case 'A':address=(a[1]<<8)|a[2];return ack()
          case 'g':{
            const at=addr(a[3]), n=(a[1]<<8|a[2])||block
            return reply((a[3]===69?dev.eeprom:dev.flash).slice(at,at+n))
          }
          case 'B':{
            assert.equal(a[3],fx?67:70)
            const at=addr(a[3]), n=(a[1]<<8|a[2])||block
            assert.equal(n,fx?block:128)
            dev.flash.fill(255,at,at+n)
            sending=a[3]
            return
          }
          case 'L':assert.ok(!fx);return ack()
          case 'E':assert.ok(!fx);dev.exit=true;return ack()
          default:assert.fail('Unexpected bootloader command '+cmd)
        }
      }})
    }
  }}
  return dev
}

test('Classic uses one bootloader selection, copies game and saves, verifies all pages, leaves EEPROM and loader intact',async()=>{
  const d=mock(false), hex=classic(), previous=d.flash.slice()
  const plan=await prepareInstall({hex,serial:d.serial,sha256:sha(hex)})
  assert.equal(d.writes.length,0)
  assert.deepEqual(readHex(Buffer.from(plan.backups[0].bytes).toString()),previous.slice(0,28672))
  assert.deepEqual(plan.backups[1].bytes,d.eeprom)
  const progress=[]
  await writeInstall(plan,f=>progress.push(f))
  assert.equal(progress.at(-1),1)
  const app=readHex(hex)
  assert.deepEqual(d.flash.slice(0,app.length),app)
  assert.ok(d.flash.slice(app.length,28672).every(x=>x===255))
  assert.deepEqual(d.flash.slice(28672),previous.slice(28672))
  assert.ok(d.eeprom.every(x=>x===11))
  assert.equal(d.opens,1)
  assert.equal(d.closes,1)
  assert.equal(d.writes.at(-1),0)
  assert.ok(d.exit)
  await assert.rejects(writeInstall(plan),/expired/)
  await plan.close()
  assert.equal(d.closes,1)
})

test('review cancellation, changed snapshot and mismatched bootloader cannot write',async()=>{
  const d=mock(false), hex=classic()
  const prepare=()=>prepareInstall({hex,serial:d.serial})
  const cancelled=await prepare()
  await cancelled.close()
  await assert.rejects(writeInstall(cancelled),/expired/)
  const changed=await prepare()
  d.eeprom[624]++
  changed.backups[1].bytes[624]++
  await assert.rejects(writeInstall(changed),/changed/)
  const incompatible=await prepare()
  d.signature[1]++
  await assert.rejects(writeInstall(incompatible),/bootloader/)
  assert.equal(d.writes.length,0)
  assert.equal(d.opens,d.closes)
})

test('idle review refreshes Caterina by reading, then expires without writing',async t=>{
  const d=mock(false)
  const plan=await prepareInstall({serial:d.serial,hex:classic()})
  t.after(()=>plan.close())
  const reads=d.evidence.filter(x=>x==='g').length
  await new Promise(resolve=>setTimeout(resolve,2100))
  assert.ok(d.evidence.filter(x=>x==='g').length>reads)
  const clock=Date.now()
  t.mock.method(Date,'now',()=>clock+301000)
  await assert.rejects(writeInstall(plan),/expired/)
  assert.equal(d.writes.length,0)
  assert.equal(d.closes,1)
})

test('invalid Classic HEX, hash or unsupported FX connection cannot trigger a write or reset',async()=>{
  const d=mock(false), serial=d.serial, hex=classic()
  await assert.rejects(prepareInstall({serial,hex:hex.slice(0,-4)}),/complete/)
  await assert.rejects(prepareInstall({serial,hex,sha256:'bad'}),/Damaged/)
  await assert.rejects(prepareInstall({serial,cart:await cart()}),/FX, FX-C or Mini/)
  assert.equal(d.writes.length,0)
  assert.equal(d.opens,d.closes)
  assert.ok(!d.exit)
})

test('Classic stops on failed verification and leaves reset vector blank on interrupted upload',async()=>{
  const d=mock(false)
  const plan=await prepareInstall({serial:d.serial,hex:classic()})
  await assert.rejects(writeInstall(plan,f=>{if(f>.25)d.damaged=true}),/verification failed/)
  assert.deepEqual(d.writes,[0,128,256])
  assert.ok(d.flash.subarray(0,128).every(x=>x===255))
  assert.equal(d.closes,1)
  assert.ok(!d.exit)
})

function existingGames(d,release){
  // An unrelated menu with a last-link sentinel, an unaligned end and a
  // development file near the top of the chip.
  d.flash.set(release.subarray(0,10*256))
  const slot=10*256
  d.flash.set(Buffer.from('ARDUBOY'),slot)
  d.flash[slot+7]=1
  put(d.flash,slot+8,5)
  put(d.flash,slot+10,65535)
  put(d.flash,slot+12,7)
  d.flash[slot+14]=4
  put(d.flash,slot+15,15)
  d.flash.fill(34,slot+256,17*256)
  d.flash[bytes-2]=47
}

test('FX appends at a non-aligned menu end, patches vectors and digest, keeps games and development data',async()=>{
  const d=mock(), release=await cart()
  existingGames(d,release)
  const previous=d.flash.slice()
  const plan=await prepareInstall({serial:d.serial,cart:release,sha256:sha(release)})
  assert.ok(!plan.replacesCart)
  assert.deepEqual(plan.backups[0].bytes,previous)
  assert.equal(d.writes.length,0)
  await writeInstall(plan)
  assert.equal(d.writes.at(-1),0)
  const info=inspectCart(d.flash)
  assert.equal(info.saveOffset%4096,0)
  assert.equal(info.slot,22*256)
  assert.equal(d.flash[info.slot+7],2)
  assert.equal(d.flash[bytes-2],47)
  assert.equal(sha(d.flash.subarray(info.code,info.offset+info.capacity)),Buffer.from(d.flash.subarray(info.slot+25,info.slot+57)).toString('hex'))
  assert.equal(unpackBook(info.data)[0].title,'Peaches')
  put(previous,10*256+10,17)
  assert.deepEqual(d.flash.subarray(0,17*256),previous.subarray(0,17*256))
  assert.equal(d.led,0x40)
  assert.equal(d.closes,1)
  // Upgrade the same slot and grow it. Preserve an existing save and full
  // blocks outside of the old and replacement versions.
  d.flash[info.saveOffset+991]=37
  const second=await prepareInstall({serial:d.serial,cart:await cart(tiers[1],'Toast')})
  assert.ok(!second.replacesCart)
  await writeInstall(second)
  const updated=inspectCart(d.flash)
  assert.equal(updated.slot,info.slot)
  assert.equal(d.flash[updated.saveOffset+991],37)
  assert.equal(unpackBook(updated.data)[0].title,'Toast')
  assert.equal(d.flash[bytes-2],47)
})

test('all four complete FX editions can install on blank chips',async()=>{
  for(const tier of tiers){
    const d=mock(), release=await cart(tier)
    const plan=await prepareInstall({serial:d.serial,cart:release})
    assert.ok(!plan.replacesCart)
    await writeInstall(plan)
    assert.deepEqual(d.flash.subarray(0,tier.bytes),release)
    assert.equal(d.opens,1)
    assert.equal(d.closes,1)
  }
})

test('an in-place FX upgrade preserves a following game and active personal recipe allocations',async t=>{
  const d=mock(), original=await cart()
  d.flash.set(original)
  const old=inspectCart(d.flash)
  d.flash[old.saveOffset+79]=69
  const next=old.saveOffset+old.saveBytes
  d.flash.set(Buffer.from('ARDUBOY'),next)
  d.flash[next+7]=1
  put(d.flash,next+8,10)
  put(d.flash,next+10,65535)
  put(d.flash,next+12,7)
  d.flash[next+14]=4
  put(d.flash,next+15,next/256+5)
  d.flash.fill(11,next+256,next+7*256)
  const neighbor=d.flash.slice(next,next+7*256)
  const plan=await prepareInstall({serial:d.serial,cart:await cart(tiers[0],'Pears')})
  t.after(()=>plan.close())
  assert.ok(!plan.replacesCart)
  await writeInstall(plan)
  const now=inspectCart(d.flash)
  assert.equal(unpackBook(now.data)[0].title,'Pears')
  assert.equal(d.flash[now.saveOffset+79],69)
  assert.deepEqual(d.flash.subarray(next,next+7*256),neighbor)
  const bigger=await prepareInstall({serial:d.serial,cart:await cart(tiers[1])})
  t.after(()=>bigger.close())
  assert.ok(bigger.replacesCart)
  await assert.rejects(writeInstall(bigger),/Confirm/)
})

test('a full menu requires separate confirmation before destructive replacement',async t=>{
  const d=mock(), release=await cart(tiers.at(-1))
  existingGames(d,release)
  put(d.flash,10*256+12,200)
  d.flash.fill(40,17*256,210*256)
  const plan=await prepareInstall({serial:d.serial,cart:release})
  t.after(()=>plan.close())
  assert.ok(plan.replacesCart)
  await assert.rejects(writeInstall(plan),/Confirm/)
  await assert.rejects(writeInstall({...plan,replacesCart:false}),/expired/)
  assert.equal(d.writes.length,0)
  await writeInstall(plan,undefined,{replaceCart:true})
  assert.deepEqual(d.flash,release)
  assert.equal(cartLayout(d.flash).last,10)
})

test('changed FX contents, invalid release and interrupted FX commands fail closed',async()=>{
  const d=mock(), release=await cart()
  const start=()=>prepareInstall({serial:d.serial,cart:release})
  release[4105]^=1
  await assert.rejects(start(),/Damaged/)
  release[4105]^=1
  const plan=await start()
  d.flash[bytes-9]=5
  await assert.rejects(writeInstall(plan),/changed/)
  assert.equal(d.writes.length,0)
  const interrupted=await start()
  d.disconnect=true
  await assert.rejects(writeInstall(interrupted),/response/)
  assert.equal(d.writes.length,1)
  assert.equal(d.evidence.at(-1),'B')
  assert.equal(d.opens,d.closes)
})

test('the five packaged releases install and verify on mock bootloader ports',
  {skip:!existsSync('build/manifest.json')}, async()=>{
    const hashes=readFileSync('build/SHA256SUMS.txt','utf8').trim().split(/\r?\n/)
    const builds=JSON.parse(readFileSync('build/manifest.json','utf8'))
    assert.equal(builds.length,5)
    for(const {name,count} of builds){
      const fx=name.includes('-FX-'), d=mock(fx)
      const filename=name+'/'+name+(fx?'-cart.bin':'.hex')
      const sha256=hashes.find(s=>s.endsWith('  '+filename)).slice(0,64)
      const bytes=readFileSync('build/'+filename)
      const options=fx?{cart:bytes}:{hex:bytes.toString('utf8')}
      const plan=await prepareInstall({serial:d.serial,sha256,...options})
      const write=writeInstall(plan)
      await Promise.all([write,plan.close()]) // late UI dismissal cannot abort the operation
      if(fx){
        assert.equal(sha(d.flash.subarray(0,bytes.length)),sha256)
        assert.equal(unpackBook(inspectCart(d.flash).data).length,count)
      } else {
        const game=readHex(options.hex)
        assert.deepEqual(d.flash.subarray(0,game.length),game)
      }
      assert.equal(d.closes,1)
    }
  })
