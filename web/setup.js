import {$,on,action,modal,progress,status,download,asset,ui} from './ui.js'
import {editions} from './catalog.js'
import {prepareInstall,writeInstall} from './install.js'

function editionName(edition) {
  const size=edition.name.replace('ArduChef-FX-','').replace(/(KiB|MiB)$/,' $1')
  const label=edition.name==='ArduChef-Classic'?'Original Arduboy':'FX, FX-C or Mini · '+size
  return label+' · '+edition.count.toLocaleString('en-US')+' recipes'
}

// Finish fetching before the port picker. It needs a fresh click, and on
// Original a new bootloader port is only visible for a few seconds.
async function getRelease(edition) {
  if(!globalThis.DecompressionStream)throw Error('Please open this page in a current version of Chrome or Edge.')
  const response=await fetch(asset(edition.path))
  if(!response.ok || !response.body)throw Error('Could not load this book. Try opening it again.')
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes=new Uint8Array(await new Response(stream).arrayBuffer())
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const sha256=Array.from(hash,v=>v.toString(16).padStart(2,'0')).join('')
  if(sha256!==edition.sha256.toLowerCase())throw Error('This download is incomplete. Reload the page and try again.')
  return edition.name==='ArduChef-Classic'?{hex:new TextDecoder().decode(bytes),sha256}:{cart:bytes,sha256}
}

export function setupInstaller() {
  const dialog=$('dialog')
  let plan,release,edition,expiry,writing=false,closed=false
  const different='<button class="link" id="anotherEdition" data-icon="left">Choose another book</button>'
  const ready=()=>dialog.open && !closed
  function guard(e) {
    if(writing){e.preventDefault();e.returnValue=true}
  }
  async function releasePort(){
    clearTimeout(expiry)
    const current=plan
    plan=null
    await current?.close()
  }
  function cleanup() {
    closed=true
    dialog.removeEventListener('close',cleanup)
    window.removeEventListener('pagehide',cleanup)
    window.removeEventListener('beforeunload',guard)
    releasePort().catch(()=>{})
  }
  dialog.addEventListener('close',cleanup)
  window.addEventListener('pagehide',cleanup)
  window.addEventListener('beforeunload',guard)

  function choose(){
    release=null
    modal('Install ArduChef',
      '<label for="edition">Choose your Arduboy and book</label><select id="edition"></select>'+
      '<p id="editionHint"></p><p>We’ll make a backup before you decide whether to install.</p>'+
      '<button class="accent" id="loadEdition" data-icon="book">Get ready</button>')
    const picker=$('edition')
    editions.forEach((e,i)=>picker.add(new Option(editionName(e),String(i))))
    picker.value=String(edition?editions.indexOf(edition):0)
    picker.onchange=()=>{
      const entry=editions[+picker.value]
      $('editionHint').textContent=entry.name==='ArduChef-Classic'?
        'For an original Arduboy. This book takes the place of your current game.':
        entry.name.endsWith('16MiB')?'The largest book uses the whole cartridge. Choose a smaller book to leave room for games.':
          'One edition fits all three models. The smallest book leaves the most room for games.'
    }
    picker.onchange()
    if(!navigator.serial?.requestPort){
      $('loadEdition').disabled=true
      status('To install over USB, open ArduChef in Chrome or Edge on a computer. You can still try the emulator here.')
      return
    }
    action('loadEdition',async()=>{
      edition=editions[+picker.value]
      picker.disabled=true
      status('Getting your book ready…')
      try {release=await getRelease(edition)}
      finally {picker.disabled=false}
      if(ready())connect()
    })
  }
  function back(){
    action('anotherEdition',async()=>{
      try {await releasePort()} finally {if(ready())choose()}
    })
  }
  function connect(){
    modal('Connect your Arduboy',
      '<b id="editionName"></b><p>Plug in a USB data cable. '+
      (release.hex?'Press Reset on your Arduboy, then quickly choose the port below.':'Open the games menu on your Arduboy.')+
      ' The port may be called <b>Arduino Leonardo</b>.</p>'+
      '<button class="accent" id="readBackup" data-icon="usb">Choose port &amp; make backup</button>'+different)
    $('editionName').textContent=editionName(edition)
    back()
    action('readBackup',async()=>{
      status('Choose the Arduboy port.')
      try {plan=await prepareInstall({...release,progress})}
      catch(e) {
        if(e.name==='NotFoundError'||e.name==='AbortError'){
          status(release.hex?'Press Reset and try again when ready.':'No device chosen. Your games are unchanged.')
          return
        }
        throw e
      }
      if(!ready()){await releasePort();return}
      expiry=setTimeout(()=>{
        if(!writing && plan && !ui.busy && ready())stopped('The connection expired. Start again to make a fresh backup.')
      },300000)
      backup()
    })
  }
  function downloads(files,done){
    const saved=new Set()
    files.forEach(({name,bytes},i)=>{
      const button=document.createElement('button')
      button.id='saveBackup'+i
      button.textContent='Download '+(files.length===1?'games and saves':name.endsWith('.hex')?'current game':'saves')
      $('backupFiles').append(button)
      on(button.id,()=>{
        download(name,bytes)
        saved.add(i)
        if(saved.size===files.length)done?.()
      })
    })
  }
  function backup(){
    modal('Keep a backup',
      '<p>Save '+(plan.backups.length===1?'this file':'both files')+' somewhere safe so you can put things back later.</p>'+
      '<div id="backupFiles"></div><p id="change"></p>'+
      '<button id="reviewInstall" class="accent" disabled>Review installation</button>'+different)
    $('change').textContent=plan.summary
    downloads(plan.backups,()=>{$('reviewInstall').disabled=false})
    on('reviewInstall',()=>confirmInstall(false))
    back()
  }
  function confirmInstall(finalWarning){
    const confirm='<button id="confirmInstall" class="accent"></button>'
    modal(finalWarning?'Replace your games menu?':'Ready to install?',
      '<b id="editionName"></b><p id="change"></p>'+
      '<p>Check that your backup downloaded. Keep the cable plugged in and this page open until the check finishes.</p>'+
      (finalWarning?different+'<label><input type="checkbox" id="acceptLoss"> I understand that games and saves may be lost.</label>'+confirm:confirm+different))
    $('editionName').textContent=editionName(edition)
    $('change').textContent=finalWarning?
      'Your current games menu will be replaced. You may lose other games, saves and custom recipes. You can cancel and try a smaller book.':plan.summary
    $('confirmInstall').textContent=finalWarning?'Yes, replace my games menu':plan.replacesCart?'Review what will be lost':plan.action
    back()
    if(plan.replacesCart && !finalWarning){
      on('confirmInstall',()=>confirmInstall(true))
      return
    }
    if(finalWarning){
      $('confirmInstall').disabled=true
      $('acceptLoss').onchange=()=>{$('confirmInstall').disabled=!$('acceptLoss').checked}
    }
    action('confirmInstall',async()=>{
      if(finalWarning && !$('acceptLoss').checked)return
      writing=true
      clearTimeout(expiry)
      modal('Installing ArduChef','<p>Keep your Arduboy connected while we check your backup, install the book and verify it.</p>')
      try {
        await writeInstall(plan,progress,{replaceCart:finalWarning})
      } catch(e) {
        if(ready())stopped(e.message)
        return
      } finally {writing=false}
      if(!ready())return
      modal('Your book is ready',
        '<p>'+(release.hex?'ArduChef will open on your Arduboy.':'Return to the games menu and open ArduChef. Look under Kitchen for a new installation.')+
        ' Press <b>A</b> to start cooking.</p><button class="accent" id="installed" data-icon="check">Done</button>')
      on('installed',()=>dialog.close())
    })
  }
  function stopped(message){
    const files=plan.backups
    releasePort().catch(()=>{})
    modal('Installation stopped','<p>Keep the original backup in case you need to restore your games and saves.</p>'+
      '<div id="backupFiles"></div>'+different)
    downloads(files)
    back()
    status(message,true)
  }
  choose()
}
