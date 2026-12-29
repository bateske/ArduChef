import {THREE} from './vendor/three.js';

// One skinned mesh and a slightly larger back face for the ink edge.
// The rendering does not depend on the kitchen scene's light or exposure.
const gloveVertex=`
#include <skinning_pars_vertex>
varying vec3 N;
varying vec3 dye;
varying vec3 local;
void main(){
  vec3 objectNormal=normal,transformed=position;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  N=normalize(normalMatrix*objectNormal);
  dye=color.rgb;
  local=position;
  vec3 p=transformed;
  #ifdef INK
    p+=normalize(objectNormal)*.015;
  #endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const gloveFragment=`
varying vec3 N;
varying vec3 dye;
varying vec3 local;
void main(){
  #ifdef INK
    vec3 rgb=vec3(.248,.065,.036);
  #else
    vec3 n=normalize(N);
    vec3 light=normalize(vec3(-.62,.83,.52));
    float sun=dot(light,n);
    vec3 fill=mix(vec3(.54,.23,.145),vec3(1.11,1.12,1.12),smoothstep(-.72,.93,sun));
    float edge=1.-max(0.,n.z);
    vec3 paint=dye;
    if(local.y<.037&&local.z>.12) {
      // Flock-printed heart on the front of the cuff.
      vec2 p=vec2(local.x/.068,(local.y+.033)/.047);
      p.y-=.68*sqrt(abs(p.x));
      paint=mix(vec3(1.,.95,.82),paint,smoothstep(.79,.99,length(p)));
    }
    if(local.y>.1&&local.z>.112) {
      float s=abs(local.x-.023)-.064-.23*(local.y-.317);
      float fold=1.-smoothstep(.52,1.,length(vec2(s/.015,(local.y-.303)/.059)));
      paint*=mix(vec3(1.),vec3(.75,.49,.35),fold);
    }
    vec3 rgb=paint*fill+vec3(.95,.69,.47)*pow(max(0.,dot(n,normalize(light+vec3(0.,0.,1.)))),24.)*.135;
    rgb+=vec3(.84,.37,.14)*pow(max(0.,dot(n,normalize(vec3(.90,.44,-.23)))),3.)*.6;
    rgb*=1.-edge*edge*.57;
  #endif
  gl_FragColor=vec4(rgb,1.);
  #include <colorspace_fragment>
}`;

const {sin,cos,PI}=Math;
const ease=(a,b,x)=>{
  const v=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return v*v*(3-2*v);
};
const blend=(a,b,t)=>a+(b-a)*t;

export function makeGlove(){
  const object=new THREE.Group(),hand=new THREE.Group();
  object.add(hand);
  const points=[],colors=[],indices=[],geometry=new THREE.BufferGeometry();
  const cream=[1,.895,.72],vanilla=[1,.944,.867],rouge=[.89,.037,.018],ruby=[.51,.009,.008];
  // Each row is a complete ring. Avoid a visible seam at the join.
  function tube(cols,rows,tint,write){
    const start=points.length/3;
    for(let row=0;row<rows;row++){
      const shade=typeof tint==='function'?tint(row):tint;
      const base=start+row*cols;
      for(let i=0;i<cols;i++){
        points.push(...write(row,2*PI*i/cols));
        colors.push(...shade);
        if(row){
          const a=base+i,b=base+(i+1)%cols;
          indices.push(a-cols,b-cols,a,a,b-cols,b);
        }
      }
    }
  }
  // The palm swells just below the first knuckle, and narrows into the cuff.
  function form(rows,color){
    tube(32,rows.length,i=>rows[i][3]||color,(i,u)=>{
      const [y,x,z]=rows[i];
      return [x*sin(u),y,z*cos(u)];
    });
  }
  form([
    [-.055,.15,.11],[.02,.173,.115],[.068,.181,.121,cream],
    [.108,.218,.130,cream],[.17,.264,.148],[.252,.301,.166],
    [.343,.318,.159],[.395,.31,.143],[.445,.281,.112],
    [.472,.243,.087],[.482,.176,.056],[.49,.002,.001]
  ],vanilla);
  form([
    [-.122,.001,.001,ruby],[-.121,.184,.123,ruby],
    [-.107,.221,.143,ruby],[-.09,.232,.155],
    [-.061,.239,.161],[.021,.243,.16],[.047,.225,.152],
    [.071,.193,.132,ruby],[.069,.001,.001,ruby]
  ],rouge);
  for(const [y,x,z] of [[-.086,.224,.146],[.04,.231,.153]]){
    const band=[];
    for(let i=0;i<=8;i++){
      const a=2*PI*i/8;
      band.push([y+.0145*sin(a),x+.017*cos(a),z+.017*cos(a)]);
    }
    form(band,cream);
  }
  // Bind once with all five digits pointing along +Y. Each chain has
  // three fixed links. The thumb starts low in the heel of the palm.
  const wrist=new THREE.Bone(),bones=[wrist];
  wrist.name='Wrist';
  hand.add(wrist);
  const skin=[],weight=[];
  function bind(a,b=a,t=0){
    skin.push(a,b,0,0);weight.push(1-t,t,0,0);
  }
  for(let i=0;i<points.length;i+=3)bind(0);
  function digit(name,x,y,z,lengths,width){
    const [l,m,n]=lengths,end=l+m+n,first=bones.length;
    const joints=name==='Thumb'?['CMC','MCP','IP']:['MCP','PIP','DIP'];
    const chain=joints.map((joint,i)=>{
      const bone=new THREE.Bone();
      bone.name=name+joint;
      if(i)bone.position.y=lengths[i-1];
      else bone.position.set(x,y,z);
      (i?bones[bones.length-1]:wrist).add(bone);
      bones.push(bone);
      return bone;
    });

    // The rounded pad and each straight section follow a single bone.
    // At a knuckle the glove blends across the two neighboring segments.
    const cap=5,rows=[];
    for(let i=-cap;i<0;i++){
      const a=i*PI/(cap*2);
      rows.push([sin(a)*width,cos(a)*width*(name==='Thumb'?1.38:1)]);
    }
    for(let i=0;i<=24;i++){
      const h=i/24;
      const swell=name==='Thumb' ? .38*(1-ease(.08,.64,h)) : 0;
      rows.push([h*end,width*(1+swell-.062*sin(h*PI))]);
    }
    for(let i=1;i<=cap;i++){
      const a=i*PI/(cap*2);
      rows.push([end+sin(a)*width,cos(a)*width]);
    }
    const band=.58*width;
    tube(18,rows.length,r=>r<=cap?cream:vanilla,(i,u)=>{
      const [h,r]=rows[i];
      if(h<l+m/2)bind(first,first+1,ease(l-band,l+band,h));
      else bind(first+1,first+2,ease(l+m-band,l+m+band,h));
      return [x+r*sin(u),y+h,z+r*cos(u)];
    });
    return chain;
  }
  const tipLength=.103;
  const index=digit('Index',-.201,.394,-.003,[.184,.137,tipLength],.094);
  const middle=digit('Middle',-.032,.419,.012,[.179,.134,.102],.089);
  const ring=digit('Ring',.124,.41,.012,[.152,.114,.086],.081);
  const pinky=digit('Pinky',.242,.373,.012,[.114,.089,.065],.072);
  const thumb=digit('Thumb',-.094,.139,-.026,[.189,.136,.114],.097);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skin,4));
  geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weight,4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  wrist.updateMatrixWorld(true);
  const rig=new THREE.Skeleton(bones);
  for(const ink of [false,true]){
    const material=new THREE.ShaderMaterial({vertexColors:true,defines:ink?{INK:1}:{},
      vertexShader:gloveVertex,fragmentShader:gloveFragment,side:ink?THREE.BackSide:THREE.FrontSide});
    const mesh=new THREE.SkinnedMesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.bind(rig,new THREE.Matrix4());
    hand.add(mesh);
  }

  // Splay at the knuckle, then flex towards the palm at each joint.
  function bend(chain,spread,base,mid,tip){
    chain[0].rotation.set(-base,0,-spread,'ZXY');
    chain[1].rotation.x=-mid;
    chain[2].rotation.x=-tip;
  }
  const at=new THREE.Vector3(),contact=new THREE.Vector3(-.155,.475,-.302);
  function pose({t=0,press=0,pet=0,snap=-1,lean=0,carry=0,hover=0}={}){
    // Meet the middle finger, slip the thumb to one side, then drive the
    // middle finger down to the palm in time with the click at 255 ms.
    const snapIn=ease(0,.132,snap),snapOut=1-ease(.84,1,snap);
    const beckon=snapIn*snapOut;
    const release=ease(.193,.243,snap);
    const strike=ease(.206,.256,snap);
    const kick=release*(1-ease(.255,.398,snap));
    const load=beckon*(1-strike);
    const curl=strike*(1-ease(.309,.475,snap));
    const rub=ease(.338,.495,snap)*(1-ease(.839,.979,snap));
    const pinch=blend(carry*(1-beckon),1,rub);
    const roll=rub*sin((snap-.449)*PI*10);
    const touch=pet*(1-beckon);
    const stroke=touch*sin(t*14),push=press*(1-beckon)*(1-.35*touch);

    bend(index,blend(-.076-.18*touch-.059*load+.13*kick,.055,pinch),
      blend(-.07+.29*push+.13*stroke-.16*load+.48*kick,.37,pinch)+.08*roll,
      blend(.105+.23*push+.09*stroke+.32*load+.25*kick,1.11,pinch)+.082*roll,
      blend(.115-.105*hover+.22*push+.04*stroke+.11*load+.11*kick,.72,pinch)-.15*roll);
    bend(middle,-.012-.17*load,
      blend(.74+.12*push,.21+.29*stroke,touch)-.22*load+.68*curl+.34*pinch,
      blend(1.04,.34+.23*stroke,touch)+.05*load+.17*curl+.21*pinch,
      blend(1.09,.35+.21*stroke,touch)-.57*load-.37*curl-.21*pinch);
    for(let i=0;i<2;i++){
      const wiggle=touch*sin(t*14-.95-i*.48);
      bend(i?pinky:ring,.045+.015*i+.24*touch,
        blend(.73+.14*push,.23+.34*wiggle,touch)+(.48-.08*i)*beckon,
        blend(1.03,.41+.23*wiggle,touch)+.21*beckon,
        blend(1.01-.13*i,.29+.19*wiggle,touch)-.2*beckon);
    }
    // Opposition sweeps the metacarpal around the saddle joint. The two
    // shorter bones fold back across it to rub the forefinger pad.
    const turn=beckon*(1-release);
    const extend=beckon*release;
    thumb[0].rotation.set(0,-blend(.38+.08*push+.94*turn-.11*extend,1.215,pinch)-.15*roll,
      blend(1.23-.14*touch-.06*hover+.087*turn-.087*extend,1.336,pinch)+.078*roll,'YZX');
    thumb[1].rotation.z=blend(-.37-.11*turn+.07*extend,-.41,pinch)+.017*roll;
    thumb[2].rotation.z=blend(-.75+.24*turn+.33*extend,-.44,pinch)-.176*roll;

    hand.rotation.set(-.015+.19*push-.09*touch+.03*beckon-.085*kick,
      .028+.06*lean+2.17*beckon+.41*kick+.69*carry-.21*roll,
      .42+.105*lean+.052*hover-.082*push-.165*touch+.056*stroke+.084*kick-.17*load-.102*roll,'ZXY');
    hand.scale.setScalar(1.066);
    // Follow the index pad through joint and wrist rotations.
    at.set(0,tipLength,0);
    for(let i=2;i>=0;i--)at.applyQuaternion(index[i].quaternion).add(index[i].position);
    // During the snap, keep the contact over the pointer as the index curls.
    at.lerp(contact,beckon).multiplyScalar(hand.scale.x).applyQuaternion(hand.quaternion);
    hand.position.set(-at.x+.042,-at.y-.088,-at.z);
  }
  pose();
  return {object,pose};
}
