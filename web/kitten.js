import {THREE,GLTFLoader} from './vendor/three.js';
import {asset,breathe} from './ui.js';
import {makeWool} from './wool.js';
import {animator} from './pose.js';

// Root normals carry broad light smoothly across neighboring fibres. Long,
// combed guard hairs catch a second, warmer light coming through from behind.
const vertex=`
#include <common>
#include <skinning_pars_vertex>
uniform float clockTime;
varying vec3 paint;
#ifdef HAIR
uniform highp sampler2D coatData;
uniform highp sampler2D fluffData;
uniform float brushTime;
uniform float loft;
varying vec2 edge;
varying float density;
#endif
void main(){
  #ifdef HAIR
    int id=gl_VertexID/8;
    ivec2 addr=ivec2((id%256)*6,id/256);
    vec4 strand=texelFetch(coatData,addr,0);
    vec4 fluff=texelFetch(fluffData,ivec2(id%256,id/256),0);
    vec4 groom=texelFetch(coatData,addr+ivec2(1,0),0);
    vec3 norm=texelFetch(coatData,addr+ivec2(2,0),0).xyz;
    vec3 dye=texelFetch(coatData,addr+ivec2(3,0),0).xyz;
    vec4 weight=texelFetch(coatData,addr+ivec2(4,0),0);
    vec4 bones=texelFetch(coatData,addr+ivec2(5,0),0);
    vec3 root=strand.xyz;
  #else
    vec3 root=position;
    vec3 norm=normal;
    vec3 dye=color.rgb;
    vec4 weight=skinWeight;
    vec4 bones=skinIndex;
  #endif
  mat4 blend=getBoneMatrix(bones.x)*weight.x;
  if(weight.y>0.)blend+=getBoneMatrix(bones.y)*weight.y;
  if(weight.z>0.)blend+=getBoneMatrix(bones.z)*weight.z;
  if(weight.w>0.)blend+=getBoneMatrix(bones.w)*weight.w;
  mat4 skin=bindMatrixInverse*blend*bindMatrix;
  vec3 p=(modelViewMatrix*skin*vec4(root,1.)).xyz;
  vec3 n=normalize(normalMatrix*mat3(skin)*norm);
  vec3 light=normalize(vec3(-.61,.78,.74));
  vec3 window=normalize(vec3(.66,.85,-.42));
  float sun=dot(n,light);
  float rim=pow(1.-abs(n.z),2.);
  float back=max(0.,dot(n,window));
  #ifdef CHECK
    vec2 uv=mat2(.94,-.342,.342,.94)*position.xy*9.;
    float lines=dot(smoothstep(.45,.55,fract(uv)),vec2(.5));
    dye=mix(dye,vec3(1.,.88,.74),.66*lines*lines);
  #endif
  vec3 amber=vec3(1.,.696,.39);
  float lit=.60+.405*sun+.04*sun*sun;
  vec3 diffuse=dye*(vec3(.22,.103,.078)+lit*vec3(.92,.961,1.04));
  vec3 gloss=vec3(1.,.87,.7)*(.205*rim+.055*pow(max(0.,sun),8.));
  gloss+=amber*back*back*.74;
  #ifdef HAIR
    float along=position.y, seed=strand.w, len=groom.x;
    float unit=length(modelViewMatrix[0].xyz);
    vec3 flow=normalize(normalMatrix*mat3(skin)*groom.yzw);
    // Each follicle remembers the last comb stroke in its own rest space.
    // Reverse strokes open the coat. A downward pass lays the tips together.
    float memory=1.-smoothstep(.36,4.6,brushTime-fluff.w);
    float lift=fluff.z*memory;
    float poof=max(lift,0.),smoothDown=max(-lift,0.);
    vec3 push=normalMatrix*mat3(skin)*vec3(fluff.xy,0.)*unit;
    float lock=sin(17.*root.x+9.*root.y)+.48*cos(18.*root.y-11.*root.z);
    vec3 tousle=vec3(.34*lock+.42*sin(seed*14.),.27+.26*cos(seed*24.),.04);
    float touch=min(1.,length(push.xy)*memory);
    flow=normalize(flow*(1.-.26*touch)+1.43*push*memory+poof*tousle);
    len*=1.+poof*(.60+.17*lock)-.42*smoothDown;
    float breeze=.049*sin(clockTime*2.5+root.x*4.+root.y*3.);
    vec3 tip=normalize(flow+vec3(breeze,-.14,.02));
    vec2 perp=normalize(vec2(-tip.y,tip.x)+.0001);
    float curl=sin(seed*29.+along*5.6)*.118*along;
    vec3 path=mix(n,tip,.42+.58*along)*along+vec3(perp*curl*(1.+poof-.79*smoothDown),0.);
    float width=mix(.010,.018,seed)*(1.-.87*along)*loft;
    p+=unit*(path*len+vec3(perp*position.x*width,0.));
    // Kajiya-style tangent glint and transmission across backlit edges.
    float glint=1.-abs(dot(tip,normalize(light+vec3(0.,0.,1.))));
    float halo=(.11+.84*back+.24*max(0.,n.x))*smoothstep(.12,.94,1.-abs(n.z));
    gloss+=amber*(.5+along)*halo+vec3(1.,.90,.73)*along*(.095+.36*pow(glint,6.));
    diffuse*=(.82+.21*seed+.12*along);
    diffuse*=1.+touch*(along-.56)*.32;
    gloss+=vec3(1.,.85,.58)*poof*.15*along;
    edge=position.xy;
    density=(.52-.245*smoothstep(.235,.64,len))*(.80+seed*.20);
  #endif
  #ifdef INK
    diffuse=dye*(.88+.17*sun);
    gloss*=.04;
  #endif
  #ifdef EYES
    diffuse=dye;
    gloss=vec3(.16,.104,.08)*pow(max(0.,dot(n,normalize(vec3(-.36,.52,1.)))),32.);
  #endif
  paint=diffuse+gloss;
  gl_Position=projectionMatrix*vec4(p,1.);
}`;
const fragment=`varying vec3 paint;
#ifdef HAIR
varying vec2 edge;
varying float density;
#endif
void main(){
  float alpha=1.;
  #ifdef HAIR
    alpha=density*(1.-smoothstep(.33,1.,abs(edge.x)))*(1.-smoothstep(.38,1.,edge.y));
  #endif
  gl_FragColor=vec4(paint,alpha);
  #include <colorspace_fragment>
}`;

// A seeded groom on the neutral skin. Long wisps on the crown and cheeks,
// a velvet muzzle and clean eye rims. Comb neighboring hairs into loose locks.
function comb(root,normal,region,seed,random,out,i){
  const {x,y,z}=root,a=Math.abs(x);
  const {sin,cos,max,hypot}=Math;
  const smooth=(v,a,b)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
  let mask=.25,down=.29,outward=.02;
  if(region==='Head'){
    const cheeks=smooth(a,.56,.99),forehead=smooth(y,1.98,2.4);
    const eye=smooth(hypot(a-.391,y-1.704),.195,.31);
    const muzzle=smooth(hypot(a,y-1.53),.245,.47);
    const whiskers=max(smooth(a,.76,.972),smooth(Math.abs(y-1.49),.069,.244));
    const side=smooth(1.12-z,.12,.41);
    const ruff=smooth(1.49-y,.05,.36);
    mask=max(side*1.08,(.09+.69*cheeks+.56*forehead+.36*ruff)*eye*muzzle*(.075+.925*max(whiskers,side,ruff)));
    if(y>2.03&&a>.7)mask*=1.-.55*smooth(y,2.03,2.21);
    if(y>1.88&&a<.52&&z>.93)mask*=smooth(y,2.02,2.19);
    if(y<1.35&&z>.50)mask*=.69+.31*smooth(y,1.09,1.35);
    down=.53-forehead*.84;
    outward=.54;
  }else if(region.startsWith('Ear')){
    mask=.41*(1.-smooth(.52*normal.z,.18,.44));
    down=-.6;
  }else if(region.startsWith('Tail')){
    mask=.72;down=.04;
  }else if(/^(Hip|Loin|Back|Thigh)/.test(region))mask=.57;
  else if(/^(Paw|Foot)/.test(region))mask=.152;
  // Longest guard hairs reach .69 units, ten times the old .069 maximum.
  const lock=sin(x*15+y*5)*cos(y*14+z*11);
  const length=Math.min(1,mask)*smooth(y,.032,.29)*Math.min(.69,
      .18+.151*random()+.37*seed**7+.049*lock);
  const spread=.59;
  const dx=normal.x+outward*x+lock*.24+spread*(random()-.5);
  const dy=normal.y-down+.25*sin(z*17+x*11)+spread*(random()-.5);
  const dz=normal.z+lock*.21+spread*(random()-.5);
  out.strand.setXYZW(i,x,y,z,seed);
  out.groom.setXYZW(i,length,dx,dy,dz);
}
// A separate, mutable texel follows each particular strand around the rig.
// Project roots only on brush frames. Outside a stroke the shader takes
// care of settling the coat, with no CPU simulation or texture uploads.
function makeBrush(coat,roots,count,material){
  const state=new Float32Array(count*4);
  const tex=new THREE.DataTexture(state,256,count/256,THREE.RGBAFormat,THREE.FloatType);
  tex.needsUpdate=true;
  material.uniforms.fluffData={value:tex};
  material.uniforms.brushTime={value:0};
  const transforms=coat.skeleton.bones.map(()=>new THREE.Matrix4());
  const depth=new Float32Array(48*48);
  const projected=new Float32Array(count*4);
  const selected=new Uint32Array(count);
  const base=new THREE.Matrix4();
  return (frame,height)=>{
    const {brush,time=frame.t,size,x,y}=frame;
    material.uniforms.brushTime.value=time;
    if(!brush?.length||!size)return;
    // Use the last painted pose. The moving glove landed on that pose,
    // even when the kitten leans into the next stroke before this draw.
    base.multiplyMatrices(coat.matrixWorld,coat.bindMatrixInverse);
    for(let i=0;i<transforms.length;i++){
      transforms[i].fromArray(coat.skeleton.boneMatrices,i*16)
        .multiply(coat.bindMatrix).premultiply(base);
    }
    const radius=Math.max(19,size*.168),radius2=radius*radius;
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(const s of brush){
      left=Math.min(left,s.ax,s.bx);right=Math.max(right,s.ax,s.bx);
      bottom=Math.min(bottom,height-s.ay,height-s.by);top=Math.max(top,height-s.ay,height-s.by);
    }
    depth.fill(-Infinity);
    let used=0;
    // Depth bins prevent stroking a hidden section of the tail through
    // the face. Head, ears and paws have rigid skin weights. Adjacent tail
    // joints can both contribute to a given root.
    for(let i=0;i<count;i++){
      const k=i*24;
      if(roots[k+4]<.009)continue;
      const a=roots[k],b=roots[k+1],c=roots[k+2];
      let px=0,py=0,pz=0;
      for(let j=0;j<4;j++){
        const weight=roots[k+16+j];
        if(!weight)break;
        const M=transforms[roots[k+20+j]].elements;
        px+=(M[0]*a+M[4]*b+M[8]*c+M[12])*weight;
        py+=(M[1]*a+M[5]*b+M[9]*c+M[13])*weight;
        pz+=(M[2]*a+M[6]*b+M[10]*c+M[14])*weight;
      }
      if(px<left-radius||px>right+radius||py<bottom-radius||py>top+radius)continue;
      const M=transforms[roots[k+20]].elements;
      if((M[2]*roots[k+8]+M[6]*roots[k+9]+M[10]*roots[k+10])<-.042*size)continue;
      const u=Math.min(47,Math.max(0,Math.floor(24+36*(px-x)/size)));
      const v=Math.min(47,Math.max(0,Math.floor(5+36*(py-height+y)/size)));
      const bin=u+48*v;
      depth[bin]=Math.max(depth[bin],pz);
      selected[used++]=i;
      projected[i*4]=px;projected[i*4+1]=py;
      projected[i*4+2]=pz;projected[i*4+3]=bin;
    }
    for(const s of brush){
      const dx=s.bx-s.ax,dy=s.ay-s.by;
      const d2=dx*dx+dy*dy;
      if(d2<.16)continue;
      const d=Math.sqrt(d2),vx=dx/d,vy=dy/d;
      for(let j=0;j<used;j++){
        const i=selected[j],k=i*24,a=i*4;
        if(projected[a+2]<depth[projected[a+3]]-size*.08)continue;
        const qx=projected[a]-s.ax,qy=projected[a+1]-height+s.ay;
        const t=Math.max(0,Math.min(1,(qx*dx+qy*dy)/d2));
        const falloff=1-((qx-t*dx)**2+(qy-t*dy)**2)/radius2;
        if(falloff<=0)continue;
        const M=transforms[roots[k+20]].elements;
        // Project direction onto the character's own axes so the combed
        // patch follows the cheek as the head turns.
        const sx=(M[0]*vx+M[1]*vy)*3.37/size;
        const sy=(M[4]*vx+M[5]*vy)*3.37/size;
        const cross=sx*roots[k+5]+sy*roots[k+6];
        const loft=Math.max(-1,Math.min(1,1.16*vy-.60*cross+.29*Math.abs(vx)));
        const f=1-Math.exp(-falloff*falloff*d*4.2/radius);
        const age=Math.min(1,Math.max(0,(time-state[a+3]-.36)/4.24));
        const keep=(1-f)*(1-age*age*(3-2*age));
        state[a]=keep*state[a]+sx*f;
        state[a+1]=keep*state[a+1]+sy*f;
        state[a+2]=keep*state[a+2]+loft*f;
        state[a+3]=time;
      }
    }
    if(used)tex.needsUpdate=true;
  };
}

// Stratified area sampling keeps the large cheeks as fluffy as the tiny feet.
// Blend the three corners' bone influences so hairs never detach at a joint.
async function grow(coat,count,material) {
  const {attributes:a,index}=coat.geometry, n=index.count;
  let seed=911,total=0;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const v=new THREE.Vector3(), w=new THREE.Vector3(), o=new THREE.Vector3();
  const area=new Float32Array(n/3);
  for(let i=0;i<n;i+=3) {
    o.fromBufferAttribute(a.position,index.getX(i));
    v.fromBufferAttribute(a.position,index.getX(i+1)).sub(o);
    w.fromBufferAttribute(a.position,index.getX(i+2)).sub(o);
    area[i/3]=total+=v.cross(w).length();
  }
  // One indexed batch, even on software WebGL implementations which expand
  // small instances to individual draws. Each ribbon shares six RGBA texels.
  const geom=new THREE.BufferGeometry();
  const ribbon=new Int8Array(24*count),triangles=new Uint32Array(18*count);
  const corners=[0,1,2,2,1,3,2,3,4,4,3,5,4,5,6,6,5,7];
  const records=new THREE.InterleavedBuffer(new Float32Array(24*count),24);
  const out={},bones=new Float32Array(coat.skeleton.bones.length);
  ['strand','groom','normal','color','skinWeight','skinIndex'].forEach((name,i)=>{
    out[name]=new THREE.InterleavedBufferAttribute(records,4,i*4);
  });
  const indices=[],weights=[],top=[];
  let turn=performance.now();
  for(let i=0;i<count;i++) {
    // Comb in short sittings, so the page can keep moving.
    if(!(i&255)&&performance.now()-turn>7){await breathe();turn=performance.now();}
    for(let j=0;j<4;j++){
      const t=[0,43,91,127][j];
      const k=i*24+j*6;
      ribbon[k]=-127;ribbon[k+3]=127;ribbon[k+1]=ribbon[k+4]=t;
    }
    for(let j=0;j<18;j++)triangles[i*18+j]=i*8+corners[j];
    // The golden ratio spreads every prefix over the complete coat. A
    // smaller draw range changes density without removing a patch of hair.
    const r=total*((i*.61803398875+random()/count)%1);
    let f=0,high=area.length-1;
    while(f<high){
      const mid=(f+high)>>1;
      if(area[mid]<r)f=mid+1;else high=mid;
    }
    const p=Math.sqrt(random()),q=random(),noise=random();
    weights[0]=1-p; weights[1]=p*(1-q); weights[2]=p*q;
    top.length=0;
    for(let j=0;j<3;j++) {
      const idx=indices[j]=index.getX(f*3+j);
      for(let k=0;k<4;k++) {
        const amount=a.skinWeight.getComponent(idx,k)*weights[j];
        if(!amount)continue;
        const id=a.skinIndex.getComponent(idx,k);
        if(!bones[id])top.push(id);
        bones[id]+=amount;
      }
    }
    if(top.length>4)top.sort((l,r)=>bones[r]-bones[l]);
    for(const name of ['normal','color','position']){
      v.set(0,0,0);
      for(let j=0;j<3;j++)v.addScaledVector(w.fromBufferAttribute(a[name],indices[j]),weights[j]);
      if(name==='position')comb(v,o.fromBufferAttribute(out.normal,i),coat.skeleton.bones[top[0]].name,noise,random,out,i);
      else out[name].setXYZ(i,v.x,v.y,v.z);
    }
    let sum=0;
    for(let j=0;j<Math.min(top.length,4);j++)sum+=bones[top[j]];
    for(let j=0;j<Math.min(top.length,4);j++){
      out.skinWeight.setComponent(i,j,bones[top[j]]/sum);
      out.skinIndex.setComponent(i,j,top[j]);
    }
    for(const id of top)bones[id]=0;
  }
  const data=new THREE.DataTexture(records.array,256*6,count/256,THREE.RGBAFormat,THREE.FloatType);
  data.needsUpdate=true;
  material.uniforms.coatData={value:data};
  material.uniforms.loft={value:1};
  geom.setAttribute('position',new THREE.BufferAttribute(ribbon,3,true));
  geom.setIndex(new THREE.BufferAttribute(triangles,1));
  const hairs=new THREE.SkinnedMesh(geom,material);
  hairs.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1.5,0),3);
  hairs.bind(coat.skeleton,coat.bindMatrix);
  hairs.frustumCulled=false;
  hairs.position.copy(coat.position);
  hairs.quaternion.copy(coat.quaternion);
  hairs.scale.copy(coat.scale);
  coat.parent.add(hairs);
  const combStroke=makeBrush(coat,records.array,count,material);
  let budget=count;
  return (frame,h,slow)=>{
    const {size}=frame;
    combStroke(frame,h);
    if(slow)budget=Math.max(8192,budget>>1);
    const amount=Math.min(budget,Math.max(16384,Math.round(size*179)));
    geom.setDrawRange(0,amount*18);
    material.uniforms.loft.value=Math.min(2.1,Math.sqrt(count/amount));
  };
}

export async function createKitten(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
  if(!gl)throw Error('WebGL2 unavailable');
  const {scene:model}=await new GLTFLoader().loadAsync(asset('biscuit/Biscuit.glb'));
  const renderer=new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
  const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(0,1,1,0,.1,8000);
  const anchor=new THREE.Group();
  camera.position.z=3000;
  scene.add(anchor);anchor.add(model);
  const clockTime={value:0};
  const surface=(define='PLUSH')=>new THREE.ShaderMaterial({
    uniforms:{clockTime},vertexShader:vertex,fragmentShader:fragment,
    transparent:define==='HAIR',depthWrite:define!=='HAIR',forceSinglePass:true,
    defines:{[define]:1},vertexColors:true,side:define==='HAIR'?THREE.DoubleSide:THREE.FrontSide
  });
  const coat=model.getObjectByName('Coat');
  const types={Gingham:'CHECK',Felt:'INK',Sugar:'EYES',Glaze:'EYES'};
  model.traverse(obj=>{
    if(!obj.isMesh)return;
    obj.frustumCulled=false;
    obj.material.dispose();
    obj.material=surface(types[obj.name]);
  });
  const groom=await grow(coat,matchMedia('(pointer:coarse)').matches?24576:65536,surface('HAIR'));
  const animate=animator(model);
  // Use a separate root so the ball's virtual floor never tilts Biscuit.
  const axis=new THREE.Vector3();
  const wool=new THREE.Group(),spinner=makeWool();
  wool.add(spinner);wool.visible=false;scene.add(wool);
  let w,h,previous=0,slow=0;
  renderer.setClearColor(0,0);
  await renderer.compileAsync(scene,camera);
  return frame=>{
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(width!==w||height!==h){
      w=width;h=height;
      renderer.setPixelRatio(Math.min(devicePixelRatio,2,2400/Math.max(w,h)));
      renderer.setSize(w,h,false);
      camera.right=w;camera.top=h;camera.updateProjectionMatrix();
    }
    const {x,y,size,t}=frame;
    const elapsed=t-previous;
    previous=t;
    if(!frame.still&&frame.nap<.95&&elapsed>0&&elapsed<1.5)
      slow=Math.max(0,slow+(elapsed>.076?1:-1));
    groom(frame,h,slow>=3);
    if(slow>=3)slow=0;
    clockTime.value=t;
    anchor.position.set(x,h-y,0);
    anchor.scale.setScalar(size/3.37);
    animate(frame);
    if(frame.yarn){
      const p=frame.yarn;
      wool.visible=true;
      wool.position.set(p.x,h-p.y,p.ground<y-size*.18&&!p.held?-size:size);
      // Roll about the axis normal to travel, in the tilted floor frame.
      const turn=Math.hypot(p.dz,p.dx);
      if(turn)spinner.rotateOnWorldAxis(axis.set(p.dz,.6*p.dx,-.8*p.dx).normalize(),turn);
      wool.scale.set(p.r*(1+p.squash*.58),p.r*(1-p.squash),p.r);
    }else wool.visible=false;
    renderer.render(scene,camera);
  };
}
