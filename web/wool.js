import {THREE} from './vendor/three.js';

// Shade the ball as one soft volume. Each raised strand also has its own
// edge darkening and shallow, twisted plies anchored in the moving mesh.
const woolVertex=`
varying vec3 globe,cord;
varying float twist,dye;
void main(){
  globe=normalize(normalMatrix*position);
  cord=normalize(normalMatrix*normal);
  twist=uv.x;
  dye=uv.y;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const woolFragment=`
varying vec3 globe,cord;
varying float twist,dye;
void main(){
  vec3 n=normalize(globe),f=normalize(cord);
  vec3 light=normalize(vec3(-.62,.78,.76));
  float sun=.52+.48*dot(n,light);
  float sheen=max(0.,dot(f,light));
  float facing=max(dot(f,n),0.);
  float threads=1.-smoothstep(1.3,4.,fwidth(twist));
  float ply=threads*(.58*sin(twist)+.42*sin(2.*twist+.7));
  vec3 red=mix(vec3(.49,.003,.013),vec3(1.11,.119,.133),dye);
  vec3 rgb=red*(.21+1.1*sun)*(.23+.71*facing+.39*sheen+.14*ply);
  float rim=pow(max(0.,1.-abs(n.z)),2.);
  float tip=pow(max(0.,dot(f,normalize(light+vec3(0.,0.,1.)))),8.);
  float fuzz=pow(max(0.,dot(n,normalize(vec3(.57,.8,-.3)))),3.);
  rgb+=vec3(1.,.67,.50)*(.07*rim+.28*sun*tip+.29*fuzz);
  gl_FragColor=vec4(rgb,1.);
  #include <colorspace_fragment>
}`;

// Several groups of parallel wraps cross the sphere at different inclinations.
// The inner loops fill the gaps between the outer bands. One indexed draw.
export function makeWool(){
  const points=[],normals=[],indices=[],uv=[];
  const {sin,cos,PI}=Math;
  const axis=new THREE.Vector3(),u=new THREE.Vector3(),v=new THREE.Vector3();
  const radial=new THREE.Vector3(),across=new THREE.Vector3();
  const cuts=32,sides=7;
  function wind(x,y,z,radius,start,count,tint){
    axis.set(x,y,z).normalize();
    u.set(0,0,1).cross(axis).normalize();
    v.crossVectors(axis,u);
    for(let j=0;j<count;j++){
      const first=points.length/3;
      const shade=tint+.09*cos(3.8*j+first);
      // Slide a flattened cord around a slightly uneven latitude ring.
      for(let k=0;k<=cuts;k++){
        const a=k*2*PI/cuts;
        const b=start+.156*(j-(count-1)/2)+.014*sin(2*a+start*6+j*.2);
        radial.copy(u).multiplyScalar(cos(a)).addScaledVector(v,sin(a));
        across.copy(axis).multiplyScalar(cos(b)).addScaledVector(radial,-sin(b));
        radial.multiplyScalar(cos(b)).addScaledVector(axis,sin(b));
        for(let i=0;i<=sides;i++){
          const t=(i-.5*(sides-1))*2*PI/sides,c=cos(t),s=sin(t);
          const h=radius+.066*c,d=.101*s;
          points.push(radial.x*h+across.x*d,radial.y*h+across.y*d,radial.z*h+across.z*d);
          normals.push(radial.x*c+across.x*s,radial.y*c+across.y*s,radial.z*c+across.z*s);
          uv.push(a*33+3*t+j,shade);
          if(i&&k){
            const m=first+k*(sides+1)+i;
            indices.push(m-sides-2,m-1,m,m-sides-2,m,m-sides-1);
          }
        }
      }
    }
  }
  // The tightly wound center is covered by the larger coils.
  const core=new THREE.SphereGeometry(.818,20,12);
  const {position,normal}=core.attributes;
  points.push(...position.array);
  normals.push(...normal.array);
  indices.push(...core.index.array);
  for(let i=0;i<position.count;i++)uv.push(0,.08);
  core.dispose();
  wind(.55,.72,-.41,.823,0,19,.21);
  wind(.02,1,.34,.848,.08,6,.49);
  wind(.84,.24,.53,.873,.02,4,.32);
  wind(.41,-.87,.42,.90,.17,4,.64);
  wind(.83,.55,-.24,.924,.11,5,.24);
  wind(-.56,.77,.26,.954,.16,4,.72);
  const geometry=new THREE.BufferGeometry();
  for(const [name,values,n] of [['position',points,3],['normal',normals,3],['uv',uv,2]])
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(values,n));
  geometry.setIndex(indices);
  return new THREE.Mesh(geometry,new THREE.ShaderMaterial({vertexShader:woolVertex,fragmentShader:woolFragment}));
}
