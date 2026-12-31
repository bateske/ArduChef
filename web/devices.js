import {$,ui,icon,tell,safe,on,modal,action,status,progress,download} from './ui.js';
import {recipeText,ascii,MAX_SAVE} from './codec.js';
import {connectDevice} from './serial.js';
import {setupInstaller} from './setup.js';
import {createEmulator} from './emulator.js';

function indexOf(id,max){
  const i=Number($(id).value)-1;
  if(!Number.isInteger(i)||i<0||i>=max)throw Error('Choose a number between 1 and '+max+'.');
  return i;
}

export function initDevices({cartTools,recipe,recipes,saveRead}){
  const panel=$('panel'), serial=navigator.serial;
  const pairing='ArduChef.autoConnect';
  const emu=createEmulator({onError:e=>$('targetLabel').textContent=e.message});
  let board=null, connecting=false, ignored=null, muted=true, pending=null;
  const keys={ArrowUp:'U',ArrowDown:'D',ArrowLeft:'L',ArrowRight:'R',a:'A',b:'B',z:'A',x:'B'};
  const buttons=[...panel.querySelectorAll('[data-key]')];
  const visible=()=>panel.open&&!board&&!$('dialog').open&&!$('switcher').open;
  function press(button,down){
    if(down&&!visible())return;
    emu.key(button.dataset.key,down);
    button.classList.toggle('held',down);
  }
  for(const button of buttons){
    button.onpointerdown=e=>{
      e.preventDefault();
      button.setPointerCapture(e.pointerId);press(button,true);
    };
    button.onlostpointercapture=()=>press(button,false);
    button.onclick=e=>{
      if(!e.detail){press(button,true);setTimeout(()=>press(button,false),110);}
    };
  }
  for(const event of ['keydown','keyup'])window.addEventListener(event,e=>{
    const code=keys[e.key];
    if(!code||e.altKey||e.ctrlKey||e.metaKey||!visible())return;
    e.preventDefault();
    if(!e.repeat)press(buttons.find(b=>b.dataset.key===code),event==='keydown');
  });
  const releaseKeys=()=>buttons.forEach(button=>press(button,false));
  window.addEventListener('blur',releaseKeys);
  panel.onclose=()=>{releaseKeys();emu.pause(true);};
  on('restart',()=>emu.reset());
  on('gameSound',()=>{
    muted=!muted;emu.mute(muted);
    $('gameSound').setAttribute('aria-pressed',!muted);
  });
  async function render(){
    document.querySelector('.signal').hidden=!board;
    $('send').title='Send to '+(board?'my Arduboy':'the emulator');
    $('game').hidden=!!board;
    $('connect').innerHTML=icon('usb')+(board?'Disconnect Arduboy':'Connect an Arduboy');
    $('targetLabel').textContent=board?'Arduboy connected · '+board.slots+' personal slots':
      'Emulator · FX 512 KiB'+(emu.persistent?'':' · Saved only for this visit');
    $('usbTip').hidden=!!board;
    if(!panel.open||board)emu.pause(true);
    else await emu.mount($('screen'));
  }
  async function open(){
    if(!panel.open)panel.showModal();
    await render();
  }
  on('device',open);on('closePanel',()=>panel.close());
  async function drop(){
    const previous=board;board=null;
    await previous?.close().catch(()=>{});
    await render();
  }
  async function selectHardware(candidate){
    if(!panel.open)return true;
    return new Promise(resolve=>{
      const d=$('switcher');
      releaseKeys();
      d.onclose=()=>resolve(d.returnValue==='device' && candidate===pending);
      $('physical').onclick=()=>d.close('device');
      $('virtual').onclick=()=>d.close('stay');
      d.returnValue='stay';d.showModal();
    });
  }
  async function connect(port){
    if(connecting||board)return;
    connecting=true;
    $('connect').disabled=true;
    try{
      const candidate=await connectDevice({port,timeoutMs:port?1800:6000});
      pending=candidate;
      try{localStorage.setItem(pairing,'yes');}catch{}
      if(await selectHardware(candidate)){
        board=candidate;ignored=null;
        if(!panel.open)tell('Connected to your Arduboy');
      }else{
        ignored=pending===candidate?candidate.port:null;
        await candidate.close().catch(()=>{});
      }
      await render();
    }catch(e){
      if(!port)throw e;
      if(panel.open)$('targetLabel').textContent='Open USB sync and choose Connect to use your Arduboy.';
    }finally{pending=null;connecting=false;$('connect').disabled=false;}
  }
  on('connect',async()=>{
    if(board){ignored=board.port;await drop();}
    else await connect();
  });
  // Only a previously permitted ArduChef application port gets a handshake.
  // Bootloaders use different IDs. No 1200-baud reset or chip probing.
  const appPort=p=>{
    const info=p?.getInfo?.();
    return info?.usbVendorId===0x2341&&info.usbProductId===0x8036;
  };
  async function reconnect(port){
    if(!serial?.getPorts||board||connecting)return;
    try{
      if(localStorage.getItem(pairing)!=='yes')return;
      const ports=(await serial.getPorts()).filter(appPort);
      if(!port&&ports.length===1)port=ports[0];
      if(!port||port===ignored||!ports.includes(port))return;
      if(ui.busy||$('dialog').open||$('editor').open){
        setTimeout(()=>reconnect(port),1000);return;
      }
      await connect(port);
    }catch{/* Manual connection remains available if permission changed. */}
  }
  serial?.addEventListener?.('connect',e=>{
    const port=e.port||e.target;
    if(appPort(port))setTimeout(()=>reconnect(port),400);
  });
  serial?.addEventListener?.('disconnect',safe(async e=>{
    const port=e.port||e.target;
    if(port===ignored)ignored=null;
    if(pending?.port===port){pending=null;if($('switcher').open)$('switcher').close('lost');}
    if(board?.port!==port)return;
    if($('dialog').open && $('slot'))$('dialog').close();
    await drop();
    if(!panel.open)tell('Arduboy disconnected. Using the emulator.');
  }));
  reconnect();
  window.addEventListener('pagehide',()=>{board?.close().catch(()=>{});board=null;emu.pause(true);});
  window.addEventListener('pageshow',safe(async e=>{
    if(e.persisted){await render();await reconnect();}
  }));
  on('install',async()=>{
    if(board)await drop();
    setupInstaller();
  });
  on('cartTools',async()=>{
    if(board)await drop();
    panel.close();cartTools();
  });

  function transfers(){
    const target=board||emu;
    const physical=target!==emu;
    const current=recipe();
    const list=recipes();
    const dest=physical?'Arduboy':'Emulator';
    modal('Transfer recipes','<p id="connection"></p><label>Recipe<select id="sending"></select></label>'+
      '<div id="quick" hidden><button class="accent" id="openCard" data-icon="console">Open in emulator</button>'+
      '<small>This starts the virtual Arduboy on this recipe. Its timer and unsaved edits will reset.</small></div>'+
      '<p id="fitNotice" hidden></p>'+
      '<label>Personal slot<input type="number" min="1" value="1" id="slot"></label>'+
      '<button class="accent" id="push" data-icon="send">Send to '+dest.toLowerCase()+'</button>'+
      '<button id="pull">Copy slot to my cookbook</button>'+
      '<details><summary>More options</summary><button id="personal">Download personal recipes</button>'+
      '<button id="erase">Erase this slot</button><hr><label>Built-in recipe number<input type="number" min="1" value="1" id="idx"></label>'+
      '<button id="read">Copy built-in recipe</button></details>');
    $('connection').textContent=dest+' · '+target.slots+' personal slots · '+target.count.toLocaleString()+' built-in recipes';
    const options=$('sending');
    if(current)options.add(new Option(current.title,'current'));
    // A full 16 MiB collection can contain 35,957 entries. Offer the open
    // card directly plus a bounded shortcut to recent cookbook additions.
    list.slice(0,100).forEach((r,i)=>{if(r!==current)options.add(new Option(r.title,i));});
    if(!options.length)options.add(new Option('Open a recipe to send it',''));
    const chosen=()=>options.value==='current'?current:options.value===''?null:list[+options.value];
    const refresh=async()=>{
      const r=chosen(),quick=$('quick'),notice=$('fitNotice');
      quick.hidden=notice.hidden=true;
      $('push').classList.add('accent');
      $('push').disabled=!r;
      if(!r)return;
      try{recipeText(r,true);}
      catch{
        notice.textContent='This recipe is too long for a personal slot. For your own recipes, use a title of up to 60 characters and keep the full recipe under '+(MAX_SAVE+1)+' bytes.';
        notice.hidden=false;$('push').disabled=true;
      }
      if(!physical){
        const i=await emu.locate(r).catch(()=>-1);
        if(i>=0 && r===chosen() && quick.isConnected){
          quick.hidden=false;
          $('push').classList.remove('accent');
          if(!notice.hidden)notice.textContent='Too long for a personal slot, but already in this cookbook. Open it above.';
        }
      }
    };
    options.onchange=refresh;
    refresh();
    const slot=$('slot');slot.max=target.slots;$('idx').max=target.count;
    const run=(id,fn)=>action(id,async()=>{
      if((board||emu)!==target)throw Error('The connection changed. Open Transfer recipes again.');
      try{await fn();}catch(e){
        if(physical&&/USB|disconnected|closed|readable/i.test(e.message))await drop();
        throw e;
      }
    });
    run('openCard',async()=>{
      await emu.openCard(chosen());
      $('dialog').close();
    });
    run('personal',async()=>{
      const out=[];
      for(let i=0;i<target.slots;i++){
        const r=await target.get(i);
        if(r)out.push({...r,slot:i+1});
        progress((i+1)/target.slots,'Reading recipes');
      }
      if(out.length)download('ArduChef-personal.json',JSON.stringify(out,null,2),'application/json');
      status(out.length?out.length+' personal recipes copied.':'All personal slots are empty.');
    });
    for(const id of ['pull','read'])run(id,async()=>{
      const r=id==='pull'?await target.get(indexOf('slot',target.slots)):await target.read(indexOf('idx',target.count));
      if(!r)return status('That slot is empty.');
      if(await saveRead(r)){
        $('dialog').close();panel.close();tell('Recipe added to My cookbook');
      }
    });
    for(const id of ['push','erase'])run(id,async()=>{
      const i=indexOf('slot',target.slots);
      const r=id==='erase'?null:chosen();
      if(r){
        recipeText(r,true);
        if([r.title,...r.ingredients,...r.steps].some(s=>(ascii(s).match(/\?/g)||[]).length>(s.match(/\?/g)||[]).length))
          throw Error('Replace unsupported characters with plain text before sending.');
      }
      const before=await target.get(i);
      if(physical||!r||before){
        const warning=target.slots===2?' This can overwrite saves from other games in that part of EEPROM.':'';
        if(!confirm((r?'Send “'+r.title+'” to ':'Erase ')+dest+' slot '+(i+1)+'?'+(before?' This replaces “'+before.title+'”.':'')+warning))return;
      }
      await target.put(i,r);
      status(r?'Saved in '+dest+' slot '+(i+1)+'. Open My recipes to read it.':'Slot '+(i+1)+' cleared.');
    });
  }
  on('transfer',transfers);
  on('send',async()=>{await open();transfers();});
  return {warm:emu.prepare};
}
