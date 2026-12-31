import test from 'node:test';
import assert from 'node:assert/strict';
import {Gait,planRun,PAWS} from '../web/gait.js';

const {PI,hypot,abs,sin,cos,max,min}=Math;
const dt=1/120;

// Follow a plan in a straight line to the right, watching every step.
function follow(length,seconds,options={},after=.8){
  const gait=new Gait(options.rolling?1.2:0),plan=planRun(length,seconds,options),log=[];
  let x=0;
  for(let t=dt;t<seconds+after;t+=dt){
    const run=t<=seconds?plan.at(t):null;
    const to=run?run.way*length:length,dx=to-x;
    x=to;
    const pose=gait.step(dt,{dx,face:0,run,heading:run?PI/2:null});
    log.push({t,x,run,pose,paws:gait.paws.map(p=>({down:p.down,x:x+p.x,z:p.z,y:p.y}))});
  }
  return {gait,plan,log,x};
}
// The moments each paw comes down.
const landings=log=>log.flatMap((now,i)=>i?PAWS.flatMap((_,k)=>
  now.paws[k].down&&!log[i-1].paws[k].down?[{t:now.t,k,phase:now.pose.phase}]:[]):[]);

test('A paw on the floor stays exactly where it landed until it lifts',()=>{
  for(const [length,seconds] of [[2.4,.5],[9,1],[21,1.25]]){
    const {log}=follow(length,seconds,{},0);
    for(let i=1;i<log.length;i++)PAWS.forEach((_,k)=>{
      const a=log[i-1].paws[k],b=log[i].paws[k];
      if(a.down&&b.down)assert.ok(hypot(a.x-b.x,a.z-b.z)<.004,'Paw '+k+' slid at '+log[i].t.toFixed(2)+' s');
    });
  }
});

test('A run is a chain of half-bounds with a long leap and a gathered hop in each',()=>{
  const {log,plan}=follow(23,2,{rolling:true,through:true},0);
  const middle=landings(log).filter(l=>l.t>plan.beat&&l.t<plan.beat*3+.05);
  const front=middle.filter(l=>l.k<2),hind=middle.filter(l=>l.k>1);
  assert.ok(front.length>=4&&hind.length>=4);
  assert.ok(hind.every(l=>l.phase<.1||l.phase>.96),'Hind paws should land together at the start of the bound');
  assert.ok(front.every(l=>l.phase>.48&&l.phase<.65),'Front paws should land in turn at the end of the leap');
  const steady=log.filter(l=>l.t>plan.beat&&l.t<plan.beat*2);
  const airborne=steady.filter(l=>l.paws.every(p=>!p.down)).map(l=>l.pose);
  assert.ok(airborne.some(p=>p.flex<-.25),'Never stretched out in the air');
  assert.ok(airborne.some(p=>p.flex>.25),'Never gathered up in the air');
});

test('The back is roundest as the hind paws come in to land and longest after they push off',()=>{
  const {log,plan}=follow(23,2,{rolling:true,through:true},0);
  const poses=log.filter(l=>l.t>plan.beat&&l.t<plan.beat*2).map(l=>l.pose);
  const round=poses.reduce((a,b)=>b.flex>a.flex?b:a),long=poses.reduce((a,b)=>b.flex<a.flex?b:a);
  assert.ok(round.phase>.82,'Roundest at '+round.phase);
  assert.ok(long.phase>.26&&long.phase<.45,'Longest at '+long.phase);
  assert.ok(round.stretch<.9&&long.stretch>1.1);
});

test('Every plan covers its distance without a step backwards, in whole bounds',()=>{
  for(const length of [1.2,3,7,15,30])for(const seconds of [.42,.8,1.4])
    for(const options of [{},{rolling:true},{through:true},{rolling:true,through:true}]){
      const plan=planRun(length,seconds,options);
      assert.ok(Number.isInteger(plan.hops)&&plan.hops>0);
      let last=0;
      for(let i=0;i<=200;i++){
        const {way}=plan.at(seconds*i/200);
        assert.ok(way>=last-1e-9,'Went backwards');
        last=way;
      }
      assert.ok(abs(last-1)<1e-9);
      // He eases off the mark and brakes, unless he is already or still running.
      const v=(a,b)=>(plan.at(seconds*b).way-plan.at(seconds*a).way)/(b-a);
      if(!options.rolling)assert.ok(v(0,.03)<.1);
      if(!options.through)assert.ok(v(.97,1)<.35);
    }
});

test('He is off the floor for a marked leap',()=>{
  for(const [length,from,to] of [[12,4.5,6.9],[9,6,8.2],[16,3,5.4]]){
    const {log,plan}=follow(length,length*.11,{rolling:true,leap:[from,to]},0);
    const over=log.find(l=>l.x>=(from+to)/2);
    assert.ok(over.paws.every(p=>!p.down),'Paws down in the middle of the leap');
    assert.equal(plan.at(0).up,0);
    assert.equal(plan.at(length).up,1);
  }
});

test('After a run he stands squarely with four paws on the floor',()=>{
  for(const [length,seconds] of [[2.4,.5],[9,1],[21,1.25]]){
    const {gait,x}=follow(length,seconds,{},1.6);
    assert.equal(x,length);
    assert.equal(gait.mode,'rest');
    gait.paws.forEach((p,k)=>{
      assert.ok(p.down&&p.y===0);
      assert.ok(hypot(p.x-PAWS[k].x,p.z-PAWS[k].z)<.12);
    });
    assert.ok(abs(gait.pose.height)<.01&&abs(gait.pose.flex)<.01);
  }
});

test('A turn starts at the nose, curves the spine and brings the hips round last',()=>{
  const gait=new Gait(0),when={};
  let widest=0;
  for(let t=dt;t<1.6;t+=dt){
    const pose=gait.step(dt,{face:1.4});
    for(const part of ['head','chest','hips'])if(gait.turn[part].x>.7)when[part]??=t;
    widest=max(widest,pose.bend);
    // He picks up his paws to turn, with at least two of them always down.
    assert.ok(gait.paws.filter(p=>p.down).length>=2);
  }
  assert.ok(when.head<when.chest&&when.chest<when.hips);
  assert.ok(widest>.35&&widest<1,'Bent '+widest);
  assert.ok(abs(gait.pose.bend)<.05&&abs(gait.yaw-1.4)<.05);
});

test('On a curving run he bends and leans into the corner and swaps his leading paw',()=>{
  for(const way of [1,-1]){
    const gait=new Gait(way*.6);
    let bend=0,lean=0,yaw=.6;
    const first=[],log=[];
    for(let t=dt;t<1;t+=dt){
      yaw=.6+1.7*t;
      const pose=gait.step(dt,{dx:way*9*dt*sin(yaw),dz:9*dt*cos(yaw)});
      log.push({t,pose,paws:gait.paws.map(p=>({down:p.down}))});
      if(t>.6){bend+=pose.bend;lean+=pose.lean;}
    }
    // Yaw grows towards the right, and a lean to the right is a negative roll.
    assert.ok(bend*way>0&&lean*way<0);
    for(const l of landings(log).filter(l=>l.k<2&&l.t>.5))first.push(l.k);
    assert.ok(first.length>=2);
    // The outside front paw lands first and the inside one reaches ahead.
    const outside=way>0?0:1;
    assert.equal(first[first.indexOf(outside)+1]??1-outside,1-outside);
  }
});

test('A chase picks a gait for the speed and never leaves him hanging in the air',()=>{
  const settle=(speed,seconds=1.5)=>{
    const gait=new Gait(1.2);
    for(let t=0;t<seconds;t+=dt)gait.step(dt,{dx:speed*dt});
    return gait;
  };
  assert.equal(settle(.1).mode,'rest');
  assert.equal(settle(1).mode,'walk');
  assert.equal(settle(9).mode,'bound');
  for(let cut=1;cut<1.45;cut+=.03){
    const gait=settle(9,cut);
    for(let t=0;t<1.2;t+=dt)gait.step(dt,{});
    assert.equal(gait.mode,'rest');
    assert.ok(gait.paws.every(p=>p.down),'Still in the air after stopping at '+cut.toFixed(2));
  }
});

test('A walk always keeps two or three paws down, hind paw then front paw on each side',()=>{
  const gait=new Gait(1.2),log=[];
  for(let t=dt;t<5;t+=dt)
    log.push({t,pose:gait.step(dt,{dx:1*dt}),paws:gait.paws.map(p=>({down:p.down}))});
  const steady=log.filter(l=>l.t>2);
  assert.ok(steady.every(l=>l.paws.filter(p=>p.down).length>=2));
  const order=landings(steady).map(l=>l.k).join('');
  assert.match('2031'.repeat(5),new RegExp(order.slice(0,8)));
});

test('Darting about after a toy, no paw ever jumps from one spot to another',()=>{
  let seed=11;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  const gait=new Gait(0);
  let vx=0,vz=0,toX=0,toZ=0,wait=0,most=0,spin=0;
  for(let t=0;t<90;t+=dt){
    if((wait-=dt)<0){
      const speed=random()<.3?0:13*random(),way=2*PI*random();
      wait=.1+1.1*random();toX=speed*sin(way);toZ=speed*cos(way);
    }
    vx+=(toX-vx)*.1;vz+=(toZ-vz)*.1;
    const before=gait.paws.map(p=>({...p})),yaw=gait.yaw;
    gait.step(dt,{dx:vx*dt,dz:vz*dt});
    spin=max(spin,abs(gait.yaw-yaw)/dt);
    gait.paws.forEach((p,k)=>{
      const from=before[k];
      most=max(most,hypot(p.x-from.x+vx*dt,p.z-from.z+vz*dt,p.y-from.y));
    });
  }
  // Even the quickest swing is a movement you can follow.
  assert.ok(most<.42,'A paw moved '+most.toFixed(2)+' in a single step');
  assert.ok(spin<9.5,'Spun at '+spin.toFixed(1)+' rad/s');
});

test('Slow frames, long pauses and sudden jumps never break the pose',()=>{
  const gait=new Gait(0);
  let seed=7;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  for(let i=0;i<4000;i++){
    const jump=random()<.01?30:1;
    const pose=gait.step(.001+.084*random(),{
      dx:(random()-.5)*jump,dz:(random()-.5)*jump,face:(random()-.5)*6
    });
    const values=[pose.yaw,pose.height,pose.flex,pose.bend,pose.lean,pose.stretch,
      ...pose.paws.flatMap(p=>[p.x,p.y,p.z,p.tip,p.yaw])];
    assert.ok(values.every(Number.isFinite));
    assert.ok(abs(pose.bend)<=1.15&&abs(pose.lean)<.6&&pose.paws.every(p=>p.y>=0));
  }
  assert.ok(min(...gait.paws.map(p=>p.y))>=0);
});
