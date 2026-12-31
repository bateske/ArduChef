// Distances are in pixels at mid-field. X is across the kitchen, Z points
// toward the cook, and h is the space between the wool and the floor.
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max));
const radius=24, gravity=1550, sin=.60, cos=.80;
const far=1/.74, near=1/1.23;

export class Yarn {
  constructor(width,bottom,size,still=false,random=Math.random){
    this.still=still;
    this.random=random;
    this.hits=0;
    this.wait=1.12;
    this.watch=.18;
    this.chaseX=this.chaseY=0;
    this.vx=this.vz=this.vh=0;
    this.dx=this.dz=this.squash=0;
    this.x=this.z=this.h=0;
    this.resize(width,bottom,size);
    this.z=.42*this.depth;
    if(!still){
      this.h=Math.min(130,this.back*.61);
      this.vx=.125*width;
      this.vz=.28*this.depth;
    }else this.wait=Infinity;
    this.project();
  }

  resize(width,bottom,size){
    if(width===this.width&&bottom===this.bottom&&size===this.size)return;
    const oldDepth=this.depth,oldWidth=this.width;
    this.width=width;this.bottom=bottom;this.size=size;
    const front=Math.max(55,bottom-10);
    this.back=Math.min(front-20,Math.max(size+16,front*.29));
    const span=front-this.back;
    this.middle=(front+this.back)*.5;
    this.depth=span*(near+far)/2/sin;
    this.slope=(far-near)/this.depth;
    this.offset=-span*far/2;
    if(oldDepth){
      this.z*=this.depth/oldDepth;
      this.x*=width/oldWidth;
    }
    this.bounds();
    this.project();
  }

  // Perspective on the floor with vertical flight projected independently.
  // The inverse also lets a held ball track the finger at any depth.
  project(){
    const scale=1/(far-this.z*this.slope);
    const ground=this.middle+(this.offset+this.z*sin)*scale;
    this.screen={x:this.width/2+this.x*scale,y:ground-(radius+this.h)*cos*scale,
      ground,r:radius*scale,lift:this.h*scale*cos,squash:this.squash,
      dx:this.dx/radius,dz:this.dz/radius};
  }
  depthAt(y,height){
    const d=y-this.middle;
    return clamp((d*far-this.offset+height*cos)/Math.max(.15,sin+d*this.slope),0,this.depth);
  }
  bounds(){
    // The two side walls spread apart at the back, like a camera frustum.
    if(this.z<0||this.z>this.depth){
      this.z=clamp(this.z,0,this.depth);
      this.vz*=-.68;
    }
    const inv=far-this.z*this.slope;
    const half=this.width/2-5,limit=Math.max(1,half*inv-radius);
    if(Math.abs(this.x)>limit){
      const sign=Math.sign(this.x),slope=half*this.slope;
      const impact=Math.max(0,(sign*this.vx+slope*this.vz)/(1+slope*slope));
      this.x=sign*limit;
      this.vx-=sign*1.7*impact;this.vz-=slope*1.7*impact;
    }
    const ceiling=Math.max(0,((this.middle-5)*inv+this.offset+this.z*sin-radius)/cos-radius);
    if(this.h>ceiling){this.h=ceiling;this.vh=Math.min(0,-.35*this.vh);}
  }
  hold(px,py,time){
    this.grip={ox:px-this.screen.x,oy:py-this.screen.y,px,py,time,dist:0,vx:0,vy:0};
    this.vx=this.vh=this.vz=this.dx=this.dz=0;
    this.watch=0;
  }
  drag(px,py,time){
    const hand=this.grip;
    if(!hand)return;
    const elapsed=Math.max(.008,(time-hand.time)/1000);
    const dx=px-hand.px,dy=py-hand.py;
    // A quick wrist flick after a slow drag should still launch the ball.
    const weight=1-Math.exp(-elapsed/.045);
    hand.vx+=(dx/elapsed-hand.vx)*weight;
    hand.vy+=(dy/elapsed-hand.vy)*weight;
    hand.dist+=Math.hypot(dx,dy);
    hand.px=px;hand.py=py;hand.time=time;
    if(hand.dist<4)return;
    const y=py-hand.oy;
    this.h=this.still?0:12;
    this.z=this.depthAt(y,radius+this.h);
    const inv=far-this.slope*this.z;
    if(!this.z)this.h=Math.max(this.h,(this.offset-(y-this.middle)*inv)/cos-radius);
    this.x=(px-hand.ox-this.width/2)*inv;
    this.bounds();
    this.project();
  }
  release(px,py,time,cancel=false){
    const hand=this.grip;
    if(!hand)return;
    if(!cancel)this.drag(px,py,time);
    this.grip=null;
    if(cancel){this.wait=this.still?Infinity:.4;return;}
    if(hand.dist<6||this.still){this.toss();return;}
    const {x,y}=this.screen,inv=far-this.z*this.slope;
    const vz=hand.vy*inv/Math.max(.25,sin+(y-this.middle)*this.slope);
    const vx=hand.vx*inv-(x-this.width/2)*this.slope*vz;
    const speed=Math.hypot(vx,vz),limit=Math.min(1580,Math.max(770,this.width,this.depth));
    const k=Math.min(1,limit/Math.max(speed,1));
    this.vx=vx*k;this.vz=vz*k;
    this.vh=Math.min(780,Math.max(0,speed-105)*.56);
    this.wait=.34;
  }
  toss(){
    // A tap sends the ball toward the opposite end of the play area.
    this.grip=null;
    const z=(this.z<this.depth*.5?.83:.17)*this.depth;
    const x=(this.x>0?-1:1)*this.width*.23*(far-this.slope*z);
    if(this.still){
      this.x=x;this.z=z;this.h=0;
      this.wait=0;this.project();return;
    }
    this.vx=(x-this.x)*1.26;this.vz=(z-this.z)*1.26;
    this.vh=Math.min(590,Math.sqrt(gravity*this.bottom*.5));
    this.wait=.42;
  }
  fly(dt){
    const flying=this.h>0||this.vh>0;
    if(flying){
      this.h+=this.vh*dt-gravity*dt*dt/2;
      this.vh-=gravity*dt;
      if(this.h<=0){
        this.h=0;
        this.squash=Math.min(.19,-this.vh/4000);
        this.vh=this.vh< -105?-this.vh*.5:0;
        this.vx*=.83;this.vz*=.83;
      }
    }
    // Wool loses much more energy rolling on the surface than in flight.
    const speed=Math.hypot(this.vx,this.vz);
    const drag=flying?1-.14*dt:Math.max(0,1-dt*(1.18+108/Math.max(speed,1)));
    this.vx*=drag;this.vz*=drag;
    this.x+=this.vx*dt;this.z+=this.vz*dt;
    this.dx+=this.vx*dt;this.dz+=this.vz*dt;
    this.bounds();
  }
  bat(){
    this.hits++;
    this.side=this.screen.x>=this.catX?1:-1;
    // He coasts to a stop from here. See `watch` in step().
    if(this.still){this.wait=Infinity;return;}
    // Alternate longer chases with short pats. Sometimes a paw just rolls
    // the ball along the floor. Bias the next target toward open space.
    const r=this.random;
    const deep=this.z<this.depth*.5;
    const z=this.depth*(deep?.62+.33*r():.06+.34*r());
    const x=(this.x>0?-1:1)*(.12+.25*r())*this.width*(far-this.slope*z);
    const pat=this.hits%4===0;
    const k=pat?.64:1.06+.48*r();
    this.vx=clamp((x-this.x)*k,-1060,1060);
    this.vz=clamp((z-this.z)*k,-1050,1050);
    this.vh=pat?0:Math.min(360+280*r(),Math.sqrt(.62*this.bottom*gravity));
    this.watch=.21+.22*r();
    this.wait=1.48+.97*r();
  }
  step(dt,catX,catY){
    this.catX=catX;this.catY=catY;
    this.dx=this.dz=0;
    this.squash*=Math.exp(-dt*20);
    this.wait-=dt;
    this.watch-=dt;
    if(!this.grip&&!this.still){
      // Bound each integration step so a fast throw cannot miss a wall.
      const steps=Math.ceil(dt*120);
      for(let i=0;i<steps;i++)this.fly(dt/steps);
    }
    this.project();
    const {x,ground,lift}=this.screen;
    const s=this.size,edge=s*.39;
    const dx=x-catX;
    const aimX=clamp(x-Math.sign(dx)*Math.min(s*.23,Math.abs(dx)),edge,this.width-edge);
    const aimY=clamp(ground,s+5,this.bottom);
    if(this.still){
      if(this.wait<=0&&!this.grip){this.catX=aimX;this.catY=aimY;}
    }else{
      const ax=aimX-catX,ay=aimY-catY;
      const pace=clamp(Math.max(this.width,this.depth)*.54,330,750);
      const k=this.watch>0?0:Math.min(8,pace/Math.max(1,Math.hypot(ax,ay)));
      const ease=1-Math.exp(-dt*13);
      this.chaseX+=(ax*k-this.chaseX)*ease;
      this.chaseY+=(ay*k-this.chaseY)*ease;
      this.catX=clamp(catX+this.chaseX*dt,edge,this.width-edge);
      this.catY=clamp(catY+this.chaseY*dt,s+5,this.bottom);
    }
    // In a short landscape window the back edge can sit just above the
    // nearest spot where Biscuit can stand with his hat in the frame.
    if(!this.grip&&this.wait<=0&&lift<s*.19&&Math.abs(aimY-this.catY)<s*.16&&Math.abs(x-this.catX)<s*.35){
      this.bat();
      return true;
    }
    return false;
  }
}
