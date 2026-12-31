// How Biscuit gets about. This module decides where his weight, spine and paws
// are. pose.js turns that into joint angles. Nothing here draws, so the site,
// the film and the tests all share one kitten.
//
// Distances are in model units (he stands 3.37 tall in his hat). X runs to the
// right of the screen, Z towards the cook, and yaw 0 faces the cook.
//
// Slow: a walk, each hind paw followed by the front paw on its side.
// Brisk: a trot on diagonal pairs.
// Fast: a half-bound. Both hind paws push off almost together, the back opens
// into a long leap, the front paws land one after the other, then the back
// arches to swing the hind paws in underneath for the next push.
export const TALL=3.37;
const {min,max,abs,sin,cos,exp,hypot,atan2,round,floor,ceil,PI}=Math;
const clamp=(x,a,b)=>max(a,min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const frac=t=>t-floor(t);
const near=(angle,to)=>angle-2*PI*round((angle-to)/(2*PI));

// Ease a value towards another like a door on a closer. It starts gently, never
// overshoots, and is safe with any time step. Everything that switches on or
// off goes through here, so nothing about him ever jumps.
export function follow(s,to,rate,h){
  const d=s.x-to,push=(s.v+rate*d)*h,fade=exp(-rate*h);
  s.v=(s.v-rate*push)*fade;
  s.x=to+(d+push)*fade;
  return s.x;
}

// An endlessly repeating curve that passes close to its [phase,value] keys.
// Only the first few harmonics are kept, which leaves no corners to jolt him.
function loop(keys,harmonics=2){
  const rough=through(keys),n=96,waves=[];
  let level=0;
  for(let i=0;i<n;i++)level+=rough(i/n)/n;
  for(let k=1;k<=harmonics;k++){
    let c=0,s=0;
    for(let i=0;i<n;i++){
      const v=rough(i/n)*2/n;
      c+=v*cos(2*PI*k*i/n);s+=v*sin(2*PI*k*i/n);
    }
    waves.push([2*PI*k,c,s]);
  }
  return phase=>waves.reduce((sum,[w,c,s])=>sum+c*cos(w*phase)+s*sin(w*phase),level);
}
function through(keys){
  const n=keys.length;
  const key=i=>{const k=keys[(i+n)%n];return [k[0]+floor(i/n),k[1]];};
  const slope=i=>(key(i+1)[1]-key(i-1)[1])/(key(i+1)[0]-key(i-1)[0]);
  const parts=keys.map((_,i)=>[...key(i),...key(i+1),slope(i),slope(i+1)]);
  return phase=>{
    let p=frac(phase);
    if(p<keys[0][0])p++;
    const [a,u,b,v,m,o]=parts.findLast(k=>p>=k[0]);
    const d=b-a,t=(p-a)/d,r=1-t;
    return u*r*r*(1+2*t)+v*t*t*(3-2*t)+d*t*r*(m*r-o*t);
  };
}
// One bound, from the hind paws landing at 0 to landing again at 1. They leave
// the floor near .25 and the front paws land from .52.
//
// The back is roundest just before the hind paws land and longest just after
// they push off, as Schilling and Hackert measured (J Exp Biol 209:3925).
const rise=loop([[0,-.08],[.09,-.13],[.19,.02],[.27,.36],[.40,1],[.53,.44],[.64,.02],[.74,.04],[.86,.26],[.95,.10]]);
const nose=loop([[0,.09],[.10,.13],[.24,.32],[.40,.05],[.53,-.26],[.66,-.22],[.80,-.07],[.92,.04]]);
const arch=loop([[0,.92],[.10,.52],[.24,-.45],[.33,-1],[.45,-.84],[.57,-.12],[.70,.48],[.84,.88],[.95,1]]);

// Where each paw stands, measured at the ball of the paw. Front pair first.
export const PAWS=[
  {x:-.346,z:.72,fore:true},{x:.346,z:.72,fore:true},
  {x:-.405,z:-.56,fore:false},{x:.405,z:-.56,fore:false}
];
// When each paw lands within a cycle, and how much of the cycle it stays down.
const WALK={at:[.25,.75,0,.5],down:.62};
const TROT={at:[.5,0,0,.5],down:.47};
const BOUND={at:[.52,.60,.05,0],down:.24};
const REACH=.62;            // furthest a paw plants ahead of its shoulder or hip
const LAUNCH=.26,LAND=.54;  // the leap, as part of a bound
const SWING=.135;           // the quickest a paw swings forward, in seconds

// The six joints of his tail, as directions in the frame of his hips. Curled
// round his right side it matches the drawing. Behind him it streams out.
const CURL=[[.43,-.03,-.33],[.55,0,-.01],[.33,.24,.08],[.08,.38,.12],[-.14,.31,.15],[-.03,.14,.20]];
const PLUME=[[0,.42,-1],[0,.40,-1],[0,.58,-.86],[0,.86,-.60],[.03,1,-.28],[.06,1,.05]];
const unit=([x,y,z])=>{const d=hypot(x,y,z)||1;return [x/d,y/d,z/d];};
const curled=CURL.map(unit);
export const plume=PLUME.map(unit);

const turned=(x,z,a)=>[x*cos(a)+z*sin(a),z*cos(a)-x*sin(a)];

// Someone running past you still shows a little of their face. Turn profiles
// slightly towards the cook, leaving straight ahead and straight away alone.
export const facing=heading=>heading-.36*sin(heading);

export class Gait {
  constructor(yaw=0){this.stand(yaw);}

  // Drop whatever he was doing and stand squarely. With `running` he is caught
  // in full flight instead, ready to come in from the wings.
  stand(yaw=this.yaw,running=false){
    const on=running?1:0;
    this.yaw=yaw;
    this.turn={};this.aim={};
    for(const part of ['head','chest','hips']){
      this.turn[part]={x:yaw,v:0};
      this.aim[part]=yaw;
    }
    this.tilt={x:0,v:0};this.puff={x:0,v:0};
    this.vx=this.vz=0;this.fresh=running;
    this.phase=this.slip=this.pace=0;this.held=false;this.mode=running?'bound':'rest';this.last=false;this.run=null;
    this.effort={x:on,v:0};this.bound={x:on,v:0};this.grip={x:on,v:0};
    this.go=this.leap=this.fix=on;this.brisk=on;
    // Which side his tail curls to: 1 is his right as you look at him.
    this.side=1;this.curl={x:1,v:0};this.stream={x:on,v:0};
    this.tail=this.tailward().map(d=>({d,v:[0,0,0]}));
    this.beat=.38;this.lead=1;this.wait=0;
    this.paws=PAWS.map(p=>{
      const [x,z]=turned(p.x,p.z,yaw);
      return {x,z,y:0,tip:0,yaw,down:true,u:0,step:null};
    });
    this.pose=this.describe(0,0);
    return this.pose;
  }

  // dx and dz are how far he moved since the last step. `face` is the way he
  // turns when he stands still. `run` is a sample from planRun(), otherwise he
  // finds a gait to suit his speed. `heading` can say where he is about to go.
  // `look` turns his head and a little of his shoulders while he stands.
  step(dt,{dx=0,dz=0,face=0,look=face,heading=null,run=null}={}){
    if(!(dt>0))return this.pose;
    if(hypot(dx,dz)>4)return this.stand();
    const n=ceil(dt/.009),from=this.run&&run?this.run.phase:run?.phase??0;
    for(let i=1;i<=n;i++){
      const now=run&&{...run,phase:mix(from,run.phase,i/n)};
      this.advance(dt/n,dx/n,dz/n,face,look,heading,now);
    }
    this.run=run;
    return this.pose;
  }

  // True until every paw is where it belongs and his back is straight.
  get busy(){return this.fix>.02||abs(this.pose.bend)>.01||abs(this.tilt.x)>.01;}

  // Follow an angle like a weight on a spring. Lag is what bends the spine.
  // The angle itself eases across first, so a turn also starts softly. A big
  // change of direction comes round at a steady rate instead of a snap.
  swing(part,to,w,h){
    const s=this.turn[part],a=this.aim[part];
    this.aim[part]=a+(to-a)*(1-exp(-h*w*1.6));
    s.v+=(w*w*clamp(this.aim[part]-s.x,-.85,.85)-2*w*s.v)*h;
    s.x+=s.v*h;
    return s;
  }

  // Where each tail joint would like to point, in the room.
  tailward(){
    const s=this.curl.x,out=smooth(abs(s)),stream=this.stream.x;
    return curled.map((c,i)=>{
      // Changing sides always goes round behind him.
      const p=plume[i],k=out*(1-stream);
      const [x,y,z]=unit([mix(p[0]*s,c[0]*(s<0?-1:1),k),mix(p[1],c[1],k),mix(p[2],c[2],k)]);
      const [wx,wz]=turned(x,z,this.turn.hips.x);
      return [wx,y,wz];
    });
  }

  // The tail hangs on behind like a ribbon. Each joint swings after the one
  // before it, and the tip is always last to hear the news.
  drag(h,way,face,going){
    if(going&&this.go>.5){
      // Leave it on the side it will be trailing when he turns to you.
      const lag=-sin(way-face);
      if(abs(lag)>.3)this.side=lag>0?1:-1;
    }
    follow(this.stream,this.go*mix(.55,1,this.leap),9,h);
    follow(this.curl,this.side,4.5,h);
    this.tailward().forEach((to,i)=>{
      const {d,v}=this.tail[i],w=19-1.8*i;
      for(let k=0;k<3;k++)v[k]+=(w*w*(to[k]-d[k])-2*w*v[k])*h;
      const [x,z]=turned(d[0]+v[0]*h,d[2]+v[2]*h,-this.turn.hips.x);
      // However fast he spins, it slides round his back, never through him.
      const [wx,wz]=turned(x,min(z,i<4?.2:.9),this.turn.hips.x);
      const next=unit([wx,max(d[1]+v[1]*h,-.12),wz]);
      // Keep only the part of the swing that goes round, not in or out.
      const out=v[0]*next[0]+v[1]*next[1]+v[2]*next[2];
      for(let k=0;k<3;k++)v[k]-=out*next[k];
      this.tail[i].d=next;
    });
  }

  cycle(run,V,h){
    const before=this.phase;
    if(run){
      if(this.mode!=='bound')this.last=false;
      this.mode='bound';this.beat=run.beat;
      // Already on the move? Slip into the new rhythm over the first bound.
      if(!this.run&&!this.held)this.slip=this.go>.02?frac(before-run.phase+.5)-.5:0;
      this.held=true;
      this.phase=frac(run.phase+this.slip*(1-smooth(run.phase)));
      this.last=run.last;
    }else{
      const {mode}=this;
      this.held=false;
      let want=V>(mode==='bound'?2.2:3.4)?'bound':V>(mode==='walk'?.24:.42)?'walk':'rest';
      // Give a sprint a moment to show itself before settling for a stroll.
      this.wait=mode==='rest'&&want==='walk'?this.wait+h:0;
      if(this.wait>0&&this.wait<.10)want='rest';
      if(mode==='bound'&&(want!=='bound'||this.last)){
        // Nobody stops in mid-air. Finish the leap, then settle.
        this.last=true;
        this.phase+=h/this.beat;
        if(this.phase>=1){this.phase-=1;this.last=false;this.mode=want;}
      }else{
        // Start a new gait on the first beat, unless he is still moving.
        if(want!==mode){this.mode=want;if(this.go<.02)this.phase=0;}
        if(want==='bound')this.beat=clamp(.46-.012*V,.33,.44);
        else if(want==='walk')this.beat=clamp(.58+.22*V,.5,1.15)/max(V,.5);
        // The rhythm dies away when he stops. It never breaks off.
        this.pace=want!=='rest'?1/this.beat:this.pace*exp(-h*9);
        this.phase=frac(this.phase+h*this.pace);
      }
    }
    if(run||this.mode==='bound')this.pace=run&&run.crouch<1?0:1/this.beat;
    // Reach furthest with the front paw on the inside of a turn, and swap
    // leads only while both front paws are off the floor.
    if(this.phase<before){
      const v=this.turn.chest.v;
      if(abs(v)>.35)this.lead=v>0?1:-1;
    }
  }

  advance(h,dx,dz,face,look,heading,run){
    const ease=r=>1-exp(-h*r);
    if(this.fresh){this.vx=dx/h;this.vz=dz/h;this.fresh=false;}
    this.vx=mix(this.vx,dx/h,ease(run?60:24));
    this.vz=mix(this.vz,dz/h,ease(run?60:24));
    const V=hypot(this.vx,this.vz);
    this.cycle(run,V,h);
    const {mode,phase,beat}=this,rest=mode==='rest';
    const stride=V*beat;

    // The head finds the new direction first, then the chest, then the hips.
    const moving=V>.45,way=heading??atan2(this.vx,this.vz);
    const going=run?run.settle<.3:moving;
    const aim=going?facing(way):face;
    // Quick on his feet at speed. Unhurried when he turns to you at the end:
    // the head comes round, then the shoulders, and the hips shuffle after.
    this.brisk=mix(this.brisk,!going?0:run?1:clamp(V/3,0,1),ease(going?30:9));
    const quick=this.brisk;
    // The shoulders choose which way round to go. The head and hips always
    // take the same way, and the head never looks further than his neck allows.
    const to=near(going?aim:face,this.aim.chest),mid=this.turn.chest.x;
    const eye=near(going?aim-.25*sin(way):look,mid);
    this.swing('head',clamp(eye,mid-1.2,mid+1.2),mix(10,23,quick),h);
    const chest=this.swing('chest',going?to:mix(to,near(look,to),.38),mix(8.2,17,quick),h);
    const hips=this.swing('hips',going?chest.x:to,mix(4.8,16,quick),h);
    this.yaw=(chest.x+hips.x)/2;

    // Lean into a corner like a bicycle. Positive roll tips him towards -X.
    const lean=clamp(-.016*V*hips.v,-.36,.36);
    follow(this.tilt,lean,11,h);

    this.leap=follow(this.bound,mode==='bound'?1:0,run?42:14,h);
    const effort=run?smooth(run.crouch)*(1-smooth(run.settle)):
      mode==='bound'?1:rest?0:clamp(V/1.3,.3,1);
    this.go=clamp(follow(this.effort,effort,effort<this.go?15:run?42:15,h),0,1);
    this.drag(h,way,face,going);
    this.tread(h,dx,dz,V,stride,run,phase);
    this.pose=this.describe(V,stride,run,h);
  }

  // Landing order and time on the floor for the current mix of gaits.
  timing(i,V,stride){
    const t=smooth((V-1.7)/1.1),b=this.leap;
    const round1=(a,c,k)=>a+(frac(c-a+.5)-.5)*k;
    const {fore}=PAWS[i];
    // The front lead reaches to the inside. Cats usually lead with the
    // opposite hind paw, which makes it a rotary gallop.
    const j=this.lead>0?i:i^1;
    const at=round1(round1(WALK.at[i],TROT.at[i],t),BOUND.at[j],b);
    const down=mix(mix(WALK.down,TROT.down,t),min(BOUND.down,(fore?1.0:1.15)/max(stride,.1)),b);
    return [at,down];
  }

  // Where paw i belongs under him when he stands.
  home(i){
    const p=PAWS[i];
    return turned(p.x,p.z,this.turn[p.fore?'chest':'hips'].x);
  }

  tread(h,dx,dz,V,stride,run,phase){
    const {mode,paws,beat}=this,rest=mode==='rest';
    const held=run&&run.crouch<1;
    let busy=0,left=0;
    for(const p of paws)if(p.step)busy++;
    paws.forEach((p,i)=>{
      const {fore}=PAWS[i],home=this.home(i),yaw=this.turn[fore?'chest':'hips'].x;
      const [at,down]=this.timing(i,V,stride),c=frac(phase-at);
      if(p.down){
        // A paw on the floor stays on that spot while he passes over it.
        p.x-=dx;p.z-=dz;p.y=0;
        const late=hypot(p.x-home[0],p.z-home[1]);
        if(rest){
          // Standing still, tidy up any paw left somewhere awkward. This also
          // lets him turn on the spot with small, separate steps.
          const other=paws[i^1];
          if(late>(busy?.17:.085)&&busy<2&&!other.step){
            p.down=false;busy++;
            p.step={t:0,for:.15+.07*min(1,late),x:p.x,z:p.z,y:0,tip:p.tip,yaw:p.yaw};
          }else{
            const k=1-exp(-h*3);
            p.x=mix(p.x,home[0],k);p.z=mix(p.z,home[1],k);
            p.tip=mix(p.tip,0,1-exp(-h*20));
          }
        }else{
          const planted=held||this.last&&fore&&phase>.4;
          // One that is nearly due to land may as well stay where it is.
          if(!planted&&(c>=down&&c<.86||late>.86)){
            p.down=false;p.step=null;
            p.from=[p.x,p.z,p.tip,p.yaw];p.u=0;
            p.kick=[-dx/h,-dz/h];p.air=0;
          }else{
            // Roll up onto the toes for the push.
            const push=smooth((c/down-.5)/.5);
            const toe=planted?0:push*(fore?.42:.85)*mix(.6,1,this.leap);
            p.tip=mix(p.tip,toe,1-exp(-h*45));
          }
        }
      }else if(rest||p.step){
        // Finish in the nearest comfortable place.
        const s=p.step??={t:0,for:.12,x:p.x,z:p.z,y:p.y,tip:p.tip,yaw:p.yaw};
        s.t=min(1,s.t+h/s.for);
        const k=smooth(s.t),lead=rest?0:.05;
        p.x=mix(s.x,home[0]+this.vx*lead,k);p.z=mix(s.z,home[1]+this.vz*lead,k);
        p.y=mix(s.y,0,k)+.13*sin(PI*s.t)**2*(1-min(1,s.y*3));
        p.tip=mix(s.tip,0,k)+.5*sin(PI*s.t)**2*(1-s.t);
        p.yaw=mix(s.yaw,near(yaw,s.yaw),k);
        if(s.t===1){p.down=true;p.step=null;p.y=0;}
      }else{
        // Aim to land on the beat. If the beat changes while the paw is up, it
        // hurries or lands late. It never skips part of the swing.
        const time=c<down?0:(1-c)*beat;
        p.u=min(1,p.u+min(h*(1-p.u)/max(time,h),h/SWING));
        p.air+=h;
        this.reach(p,i,yaw,home,V,down,run);
      }
      left=max(left,p.down?hypot(p.x-home[0],p.z-home[1])*8:1);
    });
    // Hand the legs back to the ordinary standing pose once he is square.
    this.fix=follow(this.grip,rest&&left<.1&&this.go<.01?0:1,rest?11:60,h);
  }

  // Carry a lifted paw through the air to the next landing.
  reach(p,i,yaw,home,V,down,run){
    const {fore}=PAWS[i],b=this.leap,{phase}=this,{u}=p;
    // Land ahead of the shoulder by half the ground it is about to cover. On
    // the last bound, land where he will come to a stop.
    const ahead=min(REACH,run?.last&&fore?run.left:V*this.beat*down*.5);
    const k=ahead/max(V,.01);
    // The hind paws land well under his belly in a bound.
    const tuck=fore?-.02:.14*b*(1-(run?.last?1:0));
    const [tx,tz]=turned(0,tuck,yaw);
    const x=home[0]+this.vx*k+tx,z=home[1]+this.vz*k+tz;
    if(u>1-1e-6){
      p.down=true;p.x=x;p.z=z;p.y=0;p.yaw=yaw;
      return;
    }
    // Hind paws trail through the leap, then hurry forward under the arch.
    // Front paws fold beneath the chest, then stretch out for the landing.
    const s=smooth(mix(u,fore?(u-.06)/.78:(u-.25)/.68,b));
    const [fx,fz,tip,py]=p.from;
    const [ox,oz]=turned(0,fore?.02:-.30,yaw);
    const trail=b*smooth(u/.13)*(1-s);
    // It lifts off at the speed of the floor and comes down to meet it, so
    // there is no snatch at either end of the swing.
    const slack=.03*(1-exp(-p.air/.03))*(1-s);
    const most=min(.03,.24/max(V,.01)),due=p.air*(1-u)/max(u,.25);
    const meet=most*(1-exp(-due/most));
    p.x=mix(fx,x+this.vx*meet,s)+p.kick[0]*slack+ox*trail;
    p.z=mix(fz,z+this.vz*meet,s)+p.kick[1]*slack+oz*trail;
    p.yaw=mix(py,near(yaw,py),s);
    const lift=.19*sin(PI*u**.85)**1.15*mix(.5,1,this.go);
    const hop=fore?
      .36*sin(PI*min(1,u*1.55))**1.1*(u<.645?1:0)+.20*smooth((u-.4)/.25)*(1-smooth((u-.72)/.28)):
      .15*smooth(u/.12)*(1-smooth((u-.74)/.26))+.24*sin(PI*clamp((u-.3)/.7,0,1))**1.3;
    const body=max(0,rise(phase))*this.height*smooth(u/.16)*(1-smooth((u-.70)/.30));
    p.y=max(0,mix(lift,hop*min(1,.5+V*.1)+body*.85,b));
    const step=.55*sin(PI*min(1,u*1.3))-.22*sin(PI*max(0,u*1.6-.6));
    const kick=fore?
      1.25*sin(PI*min(1,u*1.35))-.40*sin(PI*clamp((u-.55)/.45,0,1)):
      1.5*smooth(u/.16)*(1-smooth((u-.40)/.38))-.24*sin(PI*clamp((u-.72)/.28,0,1));
    p.tip=mix(tip*(1-smooth(u*3))+step*this.go,mix(tip,kick,smooth(u*5)),b);
  }

  describe(V,stride,run=null,h=0){
    const {phase,go,leap:b,turn}=this,w=go*(1-b),a=2*PI*phase;
    const vigor=clamp(stride/5,.42,1.12)*(run?.power??1);
    this.height=.18+.30*vigor;
    const g=go*b,big=mix(.62,1,min(1,vigor));
    const crouch=run?smooth(run.crouch)*(1-smooth(phase/.16))*(run.phase<1?1:0):0;
    const height=g*rise(phase)*this.height-.05*crouch+w*(.02*cos(2*a)-.012);
    const curl=arch(phase);
    const flex=g*big*curl*(curl>0?.60:.50)*(1+.12*crouch);
    // Things that hang loose keep going when he changes direction.
    const s=this.puff;
    s.v+=(420*(height-s.x)-15*s.v)*h;s.x+=s.v*h;
    const bend=clamp(turn.chest.x-turn.hips.x,-1.15,1.15);
    const {yaw}=this,face=clamp(turn.head.x-yaw,-1.3,1.3);
    let clear=Infinity;
    const paws=this.paws.map((p,i)=>{
      const [x,z]=turned(p.x,p.z,-yaw);
      clear=min(clear,p.y);
      return {x,z,y:p.y,tip:p.tip,yaw:clamp(near(p.yaw,yaw)-yaw,-1.2,1.2)};
    });
    return {
      yaw,go,leap:b,phase,height,flex,bend,face,paws,
      pitch:g*big*nose(phase),
      stretch:1-.17*g*big*curl*(curl>0?.9:1),
      lean:this.tilt.x,
      // In a walk the hips and shoulders swing against each other.
      sway:w*.055*sin(a),weave:w*.10*sin(a-.6),
      loose:clamp(s.x-height,-.3,.3),
      tail:this.tail.map(({d})=>{const [x,z]=turned(d[0],d[2],-turn.hips.x);return [x,d[1],z];}),
      stream:this.stream.x,side:this.curl.x,
      air:max(0,clear),fix:this.fix
    };
  }
}

// Plan a run of whole bounds that lands exactly where it should. `length` is in
// model units. He crouches, springs, and brakes on his front paws. `rolling`
// joins him already at speed and `through` lets him leave without braking.
// `leap` marks the part of the way he should be in the air, such as a gap or
// the edge of something to hop onto. `power` makes the leaps higher.
export function planRun(length,seconds,{rolling=false,through=false,leap=null,power=1}={}){
  const wind=rolling?0:min(.17,seconds*.18);
  // The first push gathers speed instead of starting on a tick of the clock.
  const push=rolling?0:min(.16,(seconds-wind)*.3),time=seconds-wind-push/2;
  const start=rolling?0:LAUNCH/2,stop=through?0:(1-LAND)*2/3;
  // Distance covered by each phase of the run at a steady one unit a bound.
  const covered=(p,n)=>{
    const s=min(p,LAUNCH)/LAUNCH;
    let d=p-(rolling?0:LAUNCH*(s-(s*s*s-s*s*s*s/2)));
    if(!through&&p>n-1+LAND){
      const q=(p-(n-1+LAND))/(1-LAND);
      d-=(1-LAND)*(q-(1-(1-q)**3)/3);
    }
    return d;
  };
  const least=max(1,ceil(time/.47-.01)),most=max(least,floor(time/.255));
  const wish=clamp(round(length/4.6),least,most);
  let hops=wish,at=-1,score=Infinity;
  if(leap){
    // Choose the bound whose own leap falls nearest the marked one.
    const middle=(leap[0]+leap[1])/2;
    for(let n=least;n<=most;n++)for(let k=0;k<n;k++){
      const s=length*covered(k+.40,n)/covered(n,n);
      const miss=abs(s-middle)/length+.05*abs(n-wish);
      if(miss<score){score=miss;hops=n;at=k;}
    }
  }
  const whole=hops-start-stop,beat=time/hops;
  // Ease the spacing along so the chosen leap is exactly in place.
  const own=at<0?0:covered(at+.40,hops)/whole;
  const want=at<0?0:clamp((leap[0]+leap[1])/2/length,own*.6,1-(1-own)*.6);
  const shift=at<0?0:clamp((want-own)/(own*(1-own)),-.8,.8);
  return {
    hops,seconds,beat,
    at(t){
      const crouch=wind?clamp(t/wind,0,1):1;
      const since=max(0,t-wind),k=push?min(1,since/push):1;
      const phase=clamp((since-push*(k<1?k-k*k*k+k*k*k*k/2:.5))/beat,0,hops);
      const u=covered(phase,hops)/whole,way=clamp(u+shift*u*(1-u),0,1);
      const last=!through&&phase>=hops-1;
      return {
        way,phase:min(phase,hops-1e-6),beat,crouch,last,power,
        left:length*(1-way),
        settle:last?clamp((phase-(hops-1)-.66)/.34,0,1):0,
        up:at<0?way:smooth((phase-at-.20)/.36),
        done:t>=seconds
      };
    }
  };
}
