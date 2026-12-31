// Four close-miked kitchen gestures share a single small audio file.
// Start and duration in seconds, then gain, with silence between cues.
const sprite='sounds/kitchen.mp3';
const cues={
  tap:    [0,   .30, .14],
  turn:   [.40, .68, .12],
  almond: [1.2, .40, .17],
  breeze: [1.8, .65, .16]
};
const preference='ArduChef.kitchenSounds';

function soundFor(el) {
  const override=el.closest('[data-sound]');
  if(override)return override.dataset.sound;
  if(el.matches('nav *, [role="tab"], #list button, #next, #prev, #new, [data-recipe]'))return 'turn';
  if(el.matches('#save, #push, #send, [type="submit"], [type="checkbox"], [type="radio"], [role="switch"]'))return 'almond';
  if(el.matches('#close, #help, #device, #import, #export, summary, [aria-haspopup]'))return 'breeze';
  return 'tap';
}

export function initSounds() {
  const button=document.getElementById('sound');
  const Context=window.AudioContext||window.webkitAudioContext;
  let enabled=true;
  try {enabled=localStorage.getItem(preference)!=='off';} catch {}
  let context, loading, decoded, voice, last=-Infinity, sequence=0;
  function update() {
    if(!button)return;
    button.disabled=!Context;
    button.title=!Context?'Sounds unavailable':enabled?'Turn kitchen sounds off':'Turn kitchen sounds on';
    button.setAttribute('aria-label','Kitchen sounds');
    button.setAttribute('aria-pressed',String(Boolean(Context&&enabled)));
  }
  function preload() {
    loading??=fetch(globalThis.chefFiles?.[sprite]||sprite).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
    return loading;
  }
  function hush() {
    sequence++;
    if(!voice)return;
    const t=context.currentTime;
    voice.volume.gain.setTargetAtTime(0,t,.004);
    voice.player.stop(t+.025);
    voice=null;
  }
  // One softly breathing loop for the whole stroke, independent of clicks.
  // The source is started on a gesture and released even if pointerup is lost.
  let purrBuffer,purring,starting=false,level=0,lastStroke=0;
  function envelope(quick=false) {
    const now=context.currentTime,gain=purring.volume.gain;
    gain.cancelScheduledValues(now);
    if(level)gain.setTargetAtTime(level,now,.066);
    const fade=now+(level ? .7 : 0);
    gain.setTargetAtTime(0,fade,quick ? .006 : .105);
    // Replacing a pending stop lets another scratch catch the same breath.
    purring.end=fade+(quick ? .04 : .72);
    purring.player.stop(purring.end);
  }
  function quiet(quick=false) {
    level=0;
    if(purring&&purring.end>context.currentTime)envelope(quick);
  }
  function purr(intensity) {
    if(!intensity){quiet();return;}
    if(!enabled||!Context||document.hidden)return;
    level=.23+.26*Math.min(1,intensity);
    lastStroke=performance.now();
    if(purring&&purring.end>context.currentTime)envelope();
    else if(!starting)startPurr();
  }
  async function startPurr() {
    starting=true;
    try {
      context??=new Context({latencyHint:'interactive'});
      if(context.state!=='running')await context.resume();
      const path='biscuit/purr.mp3';
      purrBuffer??=await fetch(globalThis.chefFiles?.[path]||path)
        .then(r=>r.arrayBuffer()).then(data=>context.decodeAudioData(data));
      if(!level||!enabled||document.hidden||performance.now()-lastStroke>700)return;
      const player=context.createBufferSource(),volume=context.createGain();
      player.buffer=purrBuffer;
      player.loop=true;
      volume.gain.value=0;
      player.connect(volume).connect(context.destination);
      player.onended=()=>{
        if(purring?.player===player)purring=null;
        player.disconnect();volume.disconnect();
      };
      player.start();
      purring={player,volume};
      envelope();
    } catch {
      // Permission or decoding failure leaves the petting animation available.
      quiet();
    } finally {starting=false;}
  }
  async function play(name,alarm=false) {
    const now=performance.now();
    if(!enabled||!Context||(!alarm&&document.hidden)||!Object.hasOwn(cues,name)||now-last<90)return;
    last=now;
    const request=++sequence;
    try {
      // Only request playback during a user gesture. Never queue old clicks
      // for a later browser unlock, or let fast taps add up in volume.
      context??=new Context({latencyHint:'interactive'});
      if(context.state!=='running')await context.resume();
      decoded??=preload().then(b=>b&&context.decodeAudioData(b));
      const clip=await decoded;
      if(!clip){decoded=loading=null;return;}
      if(request!==sequence||(!alarm&&document.hidden)||performance.now()-now>180)return;
      hush();
      const [offset,length,gain]=cues[name];
      const player=context.createBufferSource(), volume=context.createGain();
      player.buffer=clip;
      const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      volume.gain.value=gain*(reduced ? .65 : 1);
      player.connect(volume).connect(context.destination);
      player.onended=()=>{
        if(voice?.player===player)voice=null;
        player.disconnect();
        volume.disconnect();
      };
      voice={player,volume};
      player.start(0,offset,length);
    } catch {
      // Audio permission or a missing asset should never interrupt a recipe.
      decoded=loading=null;
    }
  }
  // Decode ahead of the first tap. An offline context needs no permission,
  // and its buffers play in any other context.
  async function warm() {
    if(!Context||!globalThis.OfflineAudioContext)return;
    const decoder=new OfflineAudioContext(1,1,48000),path='biscuit/purr.mp3';
    const purrFile=fetch(globalThis.chefFiles?.[path]||path).then(r=>r.arrayBuffer());
    decoded??=preload().then(b=>b&&decoder.decodeAudioData(b));
    await decoded;
    purrBuffer??=await decoder.decodeAudioData(await purrFile);
  }
  update();
  button?.addEventListener('click',()=>{
    enabled=!enabled;
    try {localStorage.setItem(preference,enabled?'on':'off');} catch {}
    update();
    if(enabled){last=-Infinity;play('almond');}
    else {hush();quiet(true);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){hush();quiet(true);}});
  window.addEventListener('pagehide',()=>quiet(true));
  document.addEventListener('click',event=>{
    const el=event.target.closest?.('button, a[href], input, textarea, summary, [role="button"], [role="tab"], [role="switch"], [data-sound]');
    if(!event.isTrusted||!el||el===button||el.matches('#biscuitHit,:disabled, [aria-disabled="true"], [type="range"]'))return;
    play(soundFor(el));
  },true);
  document.addEventListener('change',event=>{
    if(event.isTrusted&&event.target.matches('select, input[type="range"]'))play(soundFor(event.target));
  },true);
  // The timer may ring while the cook has another tab in front.
  return Object.assign(name=>play(name,true),{purr,warm});
}
