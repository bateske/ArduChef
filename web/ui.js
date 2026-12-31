export const $=id=>document.getElementById(id);
const icons={
  import:'M12 3v12m-5-5 5 5 5-5M4 14v6h16v-6',
  export:'M12 16V3M7 8l5-5 5 5M4 14v6h16v-6',
  usb:'M5 10v-2h14v2a7 7 0 0 1-14 0ZM9 8V3m6 5V3m-3 14v5',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3h.01',
  plus:'M12 4v16M4 12h16',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  basket:'M2 10h20l-3 10H5ZM6 10l4-7m8 7-4-7m-5 11v2m6-2v2',
  cook:'M4 11h16v6q0 4-4 4H8q-4 0-4-4Zm-3 2h3m16 0h3M3 8h18M9 5h6V3H9Z',
  chip:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  check:'M4 13l5 5L20 6',x:'M5 5l14 14M5 19 19 5'
,
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16.5 7.5l-3 6-6 3 3-6z',
  book:'M12 6Q7 2 2 5v15q5-3 10 1 5-4 10-1V5q-5-3-10 1v15',
  console:'M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM7 6h10v5H7ZM7 16h4m-2-2v4m6-1h.1m2-2h.1',
  chef:'M6 14a4 4 0 0 1 0-8 6.3 6.3 0 0 1 12 0 4 4 0 0 1 0 8v7H6ZM6 17h12m-9-7 1 3m5-3-1 3',
  heart:'M12 21C10 19 2 14 2 8.5 2 3 9 1 12 6 15 1 22 3 22 8.5 22 14 14 19 12 21Z',
  volume:'M3 9h4l5-5v16l-5-5H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3ZM16 10l5 5m0-5-5 5',
  left:'M14.5 5 7 12l7.5 7',right:'M9 5l7.5 7L9 19',
  shuffle:'M3 6h2q3 0 7 6t7 6h2m-3 3 3-3-3-3M3 18h2q2 0 4-3m6-6q2-3 4-3h2m-3-3 3 3-3 3',
  send:'M3 4 22 2 16 21l-5-8-8-4ZM11 13 22 2',
  pot:'M4 10h16v7q0 3-3 3H7q-3 0-3-3ZM1 12h3m16 0h3M3 7h18M10 4h4',
  clock:'M21 14a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 10v4l3 2M10 2h4m-2 0v3m6 2 2-2',
  edit:'m4 16 13-13 4 4-13 13-6 2zM14 6l4 4',
  reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6'
};
export function icon(name) {
  return '<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
}
export function decorate(root=document){
  for(const node of root.querySelectorAll('[data-icon]'))node.insertAdjacentHTML('afterbegin',icon(node.dataset.icon));
}
export function asset(path){return globalThis.chefFiles?.[path]||path;}
// Give the page a turn. Unlike a timer this is not slowed in a hidden tab.
export const breathe=()=>new Promise(ok=>{
  const {port1,port2}=new MessageChannel();
  port1.onmessage=()=>{port1.close();ok();};
  port2.postMessage(0);
});
export const ui={busy:false};
let noticeTimer;
export function tell(s,bad=false){
  clearTimeout(noticeTimer);
  const el=$('notice');
  el.hidden=!s;el.textContent=s;el.className=bad?'error':'';
  noticeTimer=setTimeout(()=>el.hidden=true,bad?10000:4200);
}
export function failure(e){
  if(e.name==='NotFoundError'||e.name==='AbortError')return;
  if($('dialog').open)status(e.message,true);
  else if($('panel').open)$('targetLabel').textContent=e.message;
  else tell(e.message,true);
}
export const safe=fn=>async(...args)=>{try{await fn(...args);}catch(e){failure(e);}};
export function on(id,fn){$(id).onclick=safe(fn);}
export function modal(title,html){
  $('dialogTitle').textContent=title;
  // Only static controls go here. Recipe fields are assigned with textContent.
  $('content').innerHTML=html+'<div id="status" role="status"></div>';
  decorate($('content'));
  if(!$('dialog').open)$('dialog').showModal();
  $('dialog').scrollTop=0;
}
export function status(s,error=false){
  const el=$('status');if(!el)return;
  el.className=error?'error':'';el.textContent=s;
}
export function progress(fraction,phase){status(phase+' · '+Math.round(fraction*100)+'%');}
export function action(id,fn){
  on(id,async()=>{
    if(ui.busy)return;
    ui.busy=true;
    const buttons=[...$('dialog').querySelectorAll('button:not(:disabled)')];
    buttons.forEach(b=>b.disabled=true);
    try{await fn();}finally{ui.busy=false;buttons.forEach(b=>b.disabled=false);}
  });
}
export function download(name,parts,type='application/octet-stream'){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([parts],{type}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
