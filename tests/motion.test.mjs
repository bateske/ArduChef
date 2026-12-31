// Biscuit must always move like something with weight. These tests put the real
// rig through everything he does and watch his hips, chest, head, hat and tail
// for anything that jumps, whips or snaps from one frame to the next.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {THREE,GLTFLoader} from '../web/vendor/three.js';
import {animator} from '../web/pose.js';
import {Gait,follow,planRun} from '../web/gait.js';
import {Yarn} from '../web/yarn.js';

const {PI,sin,cos,hypot,max,min,abs}=Math;
const dt=1/60;
const PARTS=[
  ['hips','Hip',0,.7,-.6],['chest','Chest',0,.8,.3],['head','Head',0,1.7,1.2],
  ['hat','Hat',0,2.9,.4],['tail root','Tail1',.43,.49,-1.24],
  ['tail middle','Tail3',1.31,.73,-1.17],['tail tip','Tail5',1.22,1.56,-.70]
];

const data=await readFile(new URL('../web/biscuit/Biscuit.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(
  data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
const top=new THREE.Group();
top.add(scene);
const animate=animator(scene),bones={};
scene.traverse(b=>{if(b.isBone)bones[b.name]=b;});
animate({t:0});
top.updateMatrixWorld(true);
const spots=PARTS.map(([name,bone,x,y,z])=>
  ({name,bone:bones[bone],at:bones[bone].worldToLocal(new THREE.Vector3(x,y,z))}));

// Where each part is, measured from the spot on the floor beneath him.
const look=frame=>{
  animate({t:2,calm:true,...frame});
  top.updateMatrixWorld(true);
  return spots.map(({bone,at})=>bone.localToWorld(at.clone()));
};

// Speeds are in model units a second. He is 3.37 units tall. A jolt is how
// much a part changes its speed within a single frame.
class Watch{
  constructor(){this.log=[];}
  see(frame){this.log.push(look(frame));}
  check(what,speed,jolt){
    const {log}=this;
    PARTS.forEach(([name],k)=>{
      const tail=name.startsWith('tail');
      const step=i=>log[i][k].clone().sub(log[i-1][k]).divideScalar(dt);
      for(let i=2;i<log.length;i++){
        const v=step(i),change=v.clone().sub(step(i-1)).length(),at=`${name}, ${what}, ${(i*dt).toFixed(2)} s`;
        assert.ok(v.length()<speed*(tail?1.7:1),`Too fast: ${at}, ${v.length().toFixed(1)}`);
        assert.ok(change<jolt*(tail?1.4:1),`Jolted: ${at}, ${change.toFixed(1)}`);
      }
    });
  }
}

// Run `length` across the floor, then stand and settle.
function run(gait,{length,seconds,way=PI/2,face=0,after=1.2,...style},watch=new Watch()){
  const plan=planRun(length,seconds,style);
  let gone=0;
  for(let t=dt;t<=seconds+1e-9;t+=dt){
    const sample=plan.at(t),d=sample.way*length-gone;
    gone+=d;
    watch.see({gait:gait.step(dt,{dx:d*sin(way),dz:d*cos(way),heading:way,face,run:sample})});
  }
  for(let t=0;t<after;t+=dt)watch.see({gait:gait.step(dt,{face})});
  return watch;
}

test('Coming in from the wings and pulling up, nothing on him snaps',()=>{
  for(const side of [1,-1]){
    const gait=new Gait();
    gait.stand(1.2*side,true);
    run(gait,{length:3.2,seconds:.85,way:side*PI/2,face:.6*side,rolling:true}).check('arriving',10,4);
  }
});

test('Setting off, bounding, stopping and leaving are all one movement',()=>{
  run(new Gait(),{length:7,seconds:1}).check('across',13,6.5);
  run(new Gait(),{length:8,seconds:1.1,way:PI}).check('up the page',14,6.5);
  run(new Gait(),{length:8,seconds:.9,through:true,after:0}).check('leaving',13,7.5);
});

test('Turning round and glancing about are gentle',()=>{
  const gait=new Gait(.6),watch=new Watch();
  for(let t=0;t<6;t+=dt){
    const face=t>.3&&t<2?-.9:.6,glance=t>4&&t<5?0:face;
    watch.see({gait:gait.step(dt,{face,look:glance})});
  }
  watch.check('turning',7,1.4);
});

test('His tail stays on the side it trails to, and never goes through him',()=>{
  for(const side of [1,-1]){
    const gait=new Gait();
    gait.stand(1.2*side,true);
    run(gait,{length:3.2,seconds:.85,way:side*PI/2,face:.6*side,rolling:true},{see:({gait:pose})=>{
      // Running in from your left, he turns to you and the tail curls to your left.
      const x=pose.tail.slice(0,4).map(d=>d[0]*side);
      assert.ok(max(...x)<.35,'Swung across to '+max(...x).toFixed(2));
      assert.ok(max(...pose.tail.slice(0,4).map(d=>d[2]))<.35);
    }});
    assert.equal(gait.side,-side);
  }
});

test('Chasing the yarn for a minute, he never jolts',()=>{
  for(const [width,height,size] of [[1366,760,205],[390,640,144]]){
    let seed=5;
    const random=()=>(seed=seed*16807%2147483647)/2147483647;
    const yarn=new Yarn(width,height,size,false,random),gait=new Gait(-.182);
    const unit=size/3.37,watch=new Watch();
    let x=width/2,z=height;
    for(let t=0;t<60;t+=dt){
      yarn.step(dt,x,z);
      const dx=(yarn.catX-x)/unit,dz=(yarn.catY-z)/(.6*unit);
      x=yarn.catX;z=yarn.catY;
      watch.see({gait:gait.step(dt,{dx,dz,face:-.182})});
    }
    watch.check('chasing',20,9.5);
  }
});

test('A cue that switches on eases in and never overshoots',()=>{
  for(const h of [1/240,1/60,1/12]){
    const s={x:0,v:0};
    let last=0,most=0;
    for(let t=0;t<1.5;t+=h){
      const x=follow(s,1,12,h);
      assert.ok(x>=last-1e-9&&x<=1+1e-9);
      most=max(most,x-last);last=x;
    }
    assert.ok(last>.99&&(h>.05||most<.1));
  }
});
