// Optional Playwright check of install decisions, with all requests handled
// in memory. The AVR109 commands are exercised separately in install.test.mjs.
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(5000)
  const bytes=Buffer.from('firmware')
  const hash=createHash('sha256').update(bytes).digest('hex')
  const editions=['Classic','FX-512KiB','FX-1MiB','FX-8MiB','FX-16MiB'].map(name=>({
    name:'ArduChef-'+name,count:44,path:'test.pack',sha256:hash
  }))
  const modules={
    '/setup.js':readFileSync('web/setup.js','utf8'),
    '/ui.js':readFileSync('web/ui.js','utf8'),
    '/catalog.js':'export const editions='+JSON.stringify(editions),
    '/install.js':`
      export async function prepareInstall({hex,cart}){
        if(hex!=='firmware' && new TextDecoder().decode(cart)!=='firmware')throw Error('bad release')
        window.reads++
        const backups=(hex?['game.hex','saves.bin']:['games.bin']).map(name=>({name,bytes:new Uint8Array([1])}))
        return {backups,replacesCart:!!cart,action:'Install',summary:'Summary',close(){window.closedPlans++}}
      }
      export async function writeInstall(plan,progress,{replaceCart}){
        if(plan.replacesCart!==replaceCart)throw Error('missing confirmation')
        window.writes++
        progress(1,'Done')
      }`
  }
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    if(path in modules)return route.fulfill({contentType:'text/javascript',body:modules[path]})
    if(path==='/test.pack')return route.fulfill({body:gzipSync(bytes)})
    if(path!=='/')return route.abort()
    return route.fulfill({contentType:'text/html',body:`
      <button id="open">Install</button>
      <dialog id="dialog"><button id="close">Close</button><h2 id="dialogTitle"></h2><div id="content"></div></dialog>
      <script type="module">
        import {setupInstaller} from './setup.js'
        Object.defineProperty(navigator,'serial',{value:{requestPort(){}}})
        window.writes=window.reads=window.closedPlans=0
        document.getElementById('open').onclick=setupInstaller
        document.getElementById('close').onclick=()=>document.getElementById('dialog').close()
      </script>`})
  })
  await page.goto('https://chef.test/')
  const click=id=>page.click('#'+id)
  const save=async id=>{await Promise.all([page.waitForEvent('download'),click(id)])}
  await click('open')
  assert.equal(await page.locator('#edition option').count(),5)
  await click('loadEdition')
  assert.equal(await page.evaluate(()=>window.reads),0)
  await click('readBackup')
  await save('saveBackup0')
  assert.ok(await page.isDisabled('#reviewInstall'))
  await save('saveBackup1')
  await click('reviewInstall')
  await click('close')
  await page.waitForFunction(()=>window.closedPlans===1)
  assert.equal(await page.evaluate(()=>window.writes),0)
  await click('open')
  await page.selectOption('#edition','4')
  await click('loadEdition')
  await click('readBackup')
  await save('saveBackup0')
  await click('reviewInstall')
  await click('confirmInstall')
  assert.ok(await page.isDisabled('#confirmInstall'))
  assert.equal(await page.evaluate(()=>window.writes),0)
  await page.check('#acceptLoss')
  await click('confirmInstall')
  await click('installed')
  assert.equal(await page.evaluate(()=>window.writes),1)
  assert.deepEqual(errors,[])
  console.log('Installer UI passed release loading, downloads, dismissal and explicit replacement confirmation.')
} finally {await browser.close()}
