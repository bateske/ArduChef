import {THREE} from './vendor/three.js';
import {Gait,PAWS,plume} from './gait.js';

// Turns a mood and a gait into joint angles. Works in neutral character space:
// X to the right, Y up and Z out through his nose, whatever way Blender happened
// to roll each bone. Gait supplies the spine and paws. The legs are solved from
// the paws back up, so a planted paw holds still however the back moves.
const V3=THREE.Vector3,Q4=THREE.Quaternion;
const still=new Gait().pose;
const {sin,cos,max,min,abs,sqrt}=Math;
const mix=(a,b,t)=>a+(b-a)*t;

export function animator(model) {
  model.updateMatrixWorld(true);
  const bones={},e=new THREE.Euler(),q=new Q4();
  model.traverse(b=>{
    if(!b.isBone)return;
    const basis=b.getWorldQuaternion(new Q4());
    bones[b.name]={
      b,basis,name:b.name,up:bones[b.parent.name],
      origin:b.position.clone(),at:b.getWorldPosition(new V3()),
      parent:b.parent.getWorldQuaternion(new Q4()).invert(),
      pre:b.quaternion.clone().multiply(basis.clone().invert()),
      // Where the joint has got to and how far it has turned.
      spot:new V3(),turn:new Q4(),size:1
    };
  });
  // Place one joint relative to its parent. Parents must be placed first.
  function set(joint,rotation,x=0,y=0,z=0,size=1){
    const {b,basis,pre,origin,parent,at,up,spot,turn}=joint;
    b.position.set(x,y,z).applyQuaternion(parent).add(origin);
    b.quaternion.copy(pre).multiply(rotation).multiply(basis);
    b.scale.setScalar(size);
    spot.set(x,y,z).add(at);
    turn.copy(rotation);
    joint.size=size;
    if(up){
      spot.sub(up.at).multiplyScalar(up.size).applyQuaternion(up.turn).add(up.spot);
      turn.premultiply(up.turn);
      joint.size*=up.size;
    }
    return joint;
  }
  const euler=(x=0,y=0,z=0,order='YXZ')=>q.setFromEuler(e.set(x,y,z,order));
  // Returns the rotation, good until the next call.
  function pose(name,x,y,z,size,sx,sy,sz){
    set(bones[name],euler(x,y,z),sx,sy,sz,size);
    return q;
  }

  const inverse=new Q4(),whole=new Q4(),roll=new Q4(),lifted=new Q4();
  const p=new V3(),r=new V3(),middle=new V3();
  // Turn a joint to an absolute angle, given a parent already in place.
  function aim(name,absolute,x,y,z,size){
    const joint=bones[name];
    inverse.copy(joint.up.turn).invert();
    return set(joint,q.copy(inverse).multiply(absolute),x,y,z,size);
  }

  // ---- the spine. Pitch builds up from joint to joint, most of it just ahead
  // of the hips. A sideways curve is shared out from hips to shoulders.
  const spine=['Hip','Loin','Back','Chest'];
  const share=[0,.42,.75,1],curve=[-.52,-.20,.14,.48];
  const angles=spine.map(()=>new Q4()),along=spine.map((name,i)=>
    i?bones[name].at.clone().sub(bones[spine[i-1]].at):new V3());
  const seat=new V3(0,0,-.10),ribs=new V3(0,.12,.30);
  const home=bones.Hip.at.clone().add(seat).add(bones.Chest.at).add(ribs).multiplyScalar(.5);
  function torso(g){
    roll.setFromAxisAngle(r.set(0,0,1),g.lean);
    p.set(0,0,0);
    spine.forEach((name,i)=>{
      const s=share[i];
      const pitch=-g.pitch+g.flex*mix(-.54,.46,s);
      const yaw=g.bend*curve[i]+g.weave*mix(1,-1,s);
      angles[i].copy(roll).multiply(euler(pitch,yaw,g.sway*mix(1,-.8,s),'ZYX'));
      if(i)p.add(r.copy(along[i]).multiplyScalar(g.stretch).applyQuaternion(angles[i-1]));
    });
    // Balance the curve around the middle of his body, so an arch lifts his
    // back and tucks both ends in instead of swinging his chest at the floor.
    middle.copy(seat).applyQuaternion(angles[0]);
    p.add(r.copy(ribs).applyQuaternion(angles[3])).add(middle).multiplyScalar(.5);
    r.copy(home).setY(home.y+g.height).applyQuaternion(roll).sub(p).sub(bones.Hip.at);
    set(bones.Hip,angles[0],r.x,r.y,r.z);
    for(let i=1;i<4;i++){
      p.copy(along[i]).multiplyScalar(g.stretch-1);
      aim(spine[i],angles[i],p.x,p.y,p.z);
    }
  }

  // ---- the legs
  const legs=[['Shoulder','Elbow','Paw','L'],['Shoulder','Elbow','Paw','R'],
    ['Thigh','Hock','Foot','L'],['Thigh','Hock','Foot','R']].map(([a,b,c,k],i)=>{
    const top=bones[a+k],knee=bones[b+k],foot=bones[c+k];
    const upper=knee.at.clone().sub(top.at),lower=foot.at.clone().sub(knee.at);
    const line=foot.at.clone().sub(top.at).normalize();
    const pole=upper.clone().addScaledVector(line,-upper.dot(line)).normalize();
    const side=line.clone().cross(pole);
    const ball=new V3(PAWS[i].x,.02,PAWS[i].z).sub(foot.at);
    return {top,knee,foot,upper,lower,pole,ball,long:[upper.length(),lower.length()],
      rest:[frame(upper,side),frame(lower,side)].map(f=>f.invert()),
      made:[0,1,2].map(()=>new Q4()),drawn:[0,1,2].map(()=>new Q4()),move:[0,1,2].map(()=>new V3())};
  });
  function frame(along,side,out=new Q4()){
    const x=along.clone().normalize(),z=side.clone().normalize();
    return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,z.clone().cross(x),z));
  }
  const goal=new V3(),dir=new V3(),bow=new V3(),side=new V3(),joint=new V3(),axis=[new V3(),new V3(),new V3()];
  const grid=new THREE.Matrix4(),spun=new Q4();
  const face=(along,out)=>{
    axis[0].copy(along).normalize();axis[1].copy(side).cross(axis[0]);
    return out.setFromRotationMatrix(grid.makeBasis(axis[0],axis[1],side));
  };
  // Two joints to put the ball of a paw on a given spot. A long reach may
  // stretch the leg a little, which reads as fur and elastic at this size.
  function solve(leg,paw,weight){
    const {top,knee,foot,upper,lower,pole,ball,long,rest,made,drawn,move}=leg;
    drawn[0].copy(top.b.quaternion);drawn[1].copy(knee.b.quaternion);drawn[2].copy(foot.b.quaternion);
    move[0].copy(top.b.position);move[1].copy(knee.b.position);move[2].copy(foot.b.position);
    const girdle=top.up;
    lifted.copy(euler(paw.tip,paw.yaw,0));
    goal.set(paw.x,paw.y+.02,paw.z).sub(p.copy(ball).applyQuaternion(lifted));
    // Shoulder blades and hips slide along with a long reach.
    p.copy(top.at).sub(girdle.at).applyQuaternion(girdle.turn).add(girdle.spot);
    const glide=max(-.13,min(.13,.22*(goal.z-p.z-(foot.at.z-top.at.z))));
    inverse.copy(girdle.turn).invert();
    r.set(0,0,glide).applyQuaternion(inverse);
    set(top,spun.identity(),r.x,r.y,r.z,1/girdle.size);
    dir.copy(goal).sub(top.spot);
    const full=long[0]+long[1];
    const reach=max(.17,min(dir.length(),full*1.32)),k=max(1,reach/(full*.985));
    const a=long[0]*k,b=long[1]*k;
    dir.normalize();
    bow.copy(pole).applyQuaternion(girdle.turn);
    bow.addScaledVector(dir,-bow.dot(dir)).normalize();
    const c=max(-1,min(1,(a*a+reach*reach-b*b)/(2*a*reach)));
    joint.copy(dir).multiplyScalar(a*c).addScaledVector(bow,a*sqrt(1-c*c));
    side.copy(dir).cross(bow);
    face(joint,made[0]).multiply(rest[0]);
    face(p.copy(dir).multiplyScalar(reach).sub(joint),made[1]).multiply(rest[1]);
    set(top,spun.copy(inverse).multiply(made[0]),r.x,r.y,r.z,1/girdle.size);
    r.copy(upper).multiplyScalar(k-1);aim(knee.name,made[1],r.x,r.y,r.z);
    r.copy(lower).multiplyScalar(k-1);aim(foot.name,lifted,r.x,r.y,r.z);
    if(weight<1)[top,knee,foot].forEach((bone,i)=>{
      bone.b.quaternion.copy(drawn[i].slerp(bone.b.quaternion,weight));
      bone.b.position.lerpVectors(move[i],p.copy(bone.b.position),weight);
    });
  }

  // ---- the tail. Gait says which way each joint points. Going by way of the
  // plume behind him keeps the tail from twisting on its way across.
  const flow=plume.map((d,i)=>{
    const a=bones['Tail'+i].at,b=bones['Tail'+min(5,i+1)].at;
    const from=(i<5?b.clone().sub(a):new V3(-.03,.14,.20)).normalize(),back=new V3(...d);
    return {back,out:new Q4().setFromUnitVectors(from,back)};
  });
  const before=new Q4(),after=new Q4();

  const arm=new Q4(),paw=new Q4();
  // inhale, blow, nodding and calm are cues for the film. The site has no use
  // for them and leaves them out.
  return ({t,gait=still,yaw=gait.yaw,gazeX=0,gazeY=0,pet=0,nap=0,bite=0,
      wave=0,point=0,wink=0,talk=0,hop=0,squish=0,swat=0,still:frozen=false,attention=0,
      inhale=0,blow=0,nodding=0,calm=false,wag=0,plumeUp=0})=>{
    const g=gait,breath=sin(t*3.1),run=g.go*g.leap,lung=1+.27*inhale-.06*blow;
    const rub=calm?.045*sin(t*2.6):.084*sin(t*7);
    const tilt=.068+.04*sin(t*1.7)*(1-g.go)+.11*wave+pet*(rub-.24*gazeX)-.28*nap+.185*attention;
    const blink=frozen?false:((t+1.3)%4.8<.138||(t+1.57)%9.6<.095);
    const nod=.48*bite+(calm?.07:.105+cos(t*14)*.055)*pet+.10*nap+
      (calm?nodding:.11*talk)-.42*inhale+.20*blow;
    model.rotation.y=yaw;
    model.position.y=breath*.022*(1-g.go)+hop+.029*(1-g.go)+.05*inhale-.096*nap-.083*bite;
    model.scale.set(1+.07*squish,1-.115*squish-.10*nap,1);
    pose('Root');
    torso(g);
    if(bite||lung!==1){
      const {Chest}=bones;
      inverse.copy(Chest.up.turn).invert();
      p.copy(along[3]).multiplyScalar(g.stretch-1);
      set(Chest,spun.copy(inverse).multiply(Chest.turn).multiply(euler(.09*bite)),p.x,p.y,p.z,lung);
    }

    // The head rides level while the back works, and looks where he is going.
    // A loose neck keeps half of the chest's pitch and swing out of it.
    const chest=bones.Chest,level=min(1,g.go+abs(g.bend)*2+abs(g.lean)*4);
    whole.copy(euler(-.22*g.pitch+.09*bite,g.face,.35*g.lean,'ZYX'));
    inverse.copy(chest.turn).invert().multiply(whole).multiply(
      euler(gazeY*.21+nod,gazeX*.38+.18*point+.22*nap,tilt));
    p.copy(bones.Head.at).sub(chest.at);
    before.copy(chest.turn).slerp(whole,.55*level);
    r.copy(p).applyQuaternion(before).applyQuaternion(after.copy(chest.turn).invert()).sub(p);
    r.y+=run*(.05-.10*g.flex);r.z+=run*(.05-.16*min(0,g.flex));
    set(bones.Head,inverse,
      r.x+.056*nap,r.y-.45*nap-.20*bite+attention*(.036+.18*nap),
      r.z+.32*nap+.056*bite+.17*blow-.09*inhale,1/lung);
    // The hat is only resting there. It lifts as he drops and squashes as he lands.
    pose('Hat',-.055*breath+run*.05+.5*g.loose,.04*sin(t*2),
      -.096+pet*(calm?.03*cos(t*2.6):.095*cos(t*7))-.11*hop-.3*g.lean,1,
      0,max(-.04,.55*g.loose),0);
    const open=max(inhale,blow);
    pose('Jaw',0,0,0,(.44+.55*max(pet,bite,wave,talk)+.55*talk-.43*nap)*(1-open)+.62*open);

    [-1,1].forEach((s,i)=>{
      const k=s===-1?'L':'R';
      const twitch=max(0,cos(t*1.47+s))**44*sin(26*t)*.25;
      pose('Ear'+k,-.11*pet-.22*inhale+.16*blow-.24*run+.9*g.loose,.08*s*sin(t*2.75),
        s*(twitch-.26*pet-.24*nap-.12*run-.5*g.loose+.24*attention));
      const shut=blink&&open<.1||pet>.44||(nap>.5||s===1&&wink>.48)&&attention<.32;
      pose('Eye'+k,0,0,0,shut?.001:1+.10*inhale-.05*blow);
      pose('Lid'+k,0,0,0,shut?1:.001);
      const bat=max(0,s*swat);
      const raise=s===1?wave:0,indicate=point*s>0?abs(point):0;
      arm.copy(pose('Shoulder'+k,-.905*nap-.56*raise-.44*indicate-.37*bite-.22*bat,0,
        s*(1.16*raise+1.06*indicate+.31*nap+.46*bat),1/lung));
      arm.multiply(pose('Elbow'+k,.38*nap-.65*raise-.49*indicate,0,s*(.35*raise+.2*indicate),1,
        s*(.22*(raise+indicate)+.29*bat),-.27*nap+.10*bat,.16*nap+.23*raise+.1*indicate+.24*bat));
      pose('Paw'+k,-.22*raise-.13*indicate+.53*nap-.35*bat,raise*.45*sin(t*9),raise*.32*sin(t*9)-s*.42*bat);
      // Turn the waving paw out so the pink toe beans face the cook.
      if(raise>0){
        const {b,basis,pre}=bones['Paw'+k];
        paw.setFromEuler(e.set(-1.68,.23*sin(t*9),-.64+.47*sin(t*9)));
        b.quaternion.slerp(pre.clone().multiply(arm.invert()).multiply(paw).multiply(basis),min(1,raise*1.3));
      }
      pose('Thigh'+k,-.65*nap-.28*bite,0,s*nap*.55);
      pose('Hock'+k,1.29*nap+.56*bite);
      pose('Foot'+k,-.68*nap);
      const own=g.fix*(1-nap)*(1-min(1,max(bite,0)*1.4));
      const spare=own*(1-min(1,max(raise,indicate,bat*1.6)));
      if(spare>.001)solve(legs[i],g.paws[i],spare);
      if(own>.001)solve(legs[i+2],g.paws[i+2],own);
    });

    const {stream,side:hand}=g,walk=g.go*(1-g.leap);
    before.identity();
    let whip=0;
    for(let i=0;i<6;i++) {
      const lag=t*(pet&&!calm?5:2.95)+wag-i*.52,quiet=1-.7*stream;
      const beat=2*Math.PI*g.phase-i*.55;
      // It whips up and down with the bound, whichever way it is pointing. The
      // root holds it up while the hips tuck under, so it never sweeps the floor.
      whip+=run*(.11*sin(beat+.9)+(i?0:.75*g.pitch+.46*max(0,g.flex)+.2*min(0,g.flex)));
      after.setFromUnitVectors(flow[i].back,p.set(...g.tail[i])).multiply(flow[i].out);
      after.premultiply(euler(whip));
      inverse.copy(before).invert().multiply(after);
      before.copy(after);
      set(bones['Tail'+i],inverse.multiply(euler(
        .11*sin(lag)*quiet,
        hand*.18*cos(lag)*quiet+.09*walk*sin(beat),
        hand*(.098*sin(lag)*quiet+.048*pet+plumeUp-.137*nap))));
    }
  };
}
