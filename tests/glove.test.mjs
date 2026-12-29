import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGlove} from '../web/glove.js';
import {THREE} from '../web/vendor/three.js';

test('The glove snaps and rubs with fixed finger lengths and returns to the pointer',()=>{
  const glove=makeGlove();
  const mesh=glove.object.getObjectByProperty('isSkinnedMesh',true);
  const {skeleton,geometry}=mesh;
  const positions=geometry.attributes.position.array.slice();
  const lengths=skeleton.bones.map(b=>b.position.length());
  const point=(name,y=0)=>mesh.worldToLocal(
    skeleton.getBoneByName(name).localToWorld(new THREE.Vector3(0,y,0)));
  const unit=new THREE.Vector3(1,1,1);
  let rest,low=Infinity,high=0;
  for(let i=0;i<=220;i++){
    const snap=i/220;
    glove.pose({snap,t:snap*1.1});
    glove.object.updateMatrixWorld(true);
    for(const [j,bone] of skeleton.bones.entries()){
      assert.ok(bone.scale.distanceTo(unit)<1e-6);
      assert.ok(Math.abs(bone.position.length()-lengths[j])<1e-6);
    }
    // These offsets reach the center of each round pad in glove space.
    const thumb=point('ThumbIP',.114),index=point('IndexDIP',.103);
    const middle=point('MiddleDIP',.102);
    if(snap>=.14&&snap<=.19)assert.ok(thumb.distanceTo(middle)<=.097+.089);
    if(snap>=.26&&snap<=.31)assert.ok(thumb.distanceTo(middle)>.3);
    if(snap>=.5&&snap<=.83){
      const gap=thumb.distanceTo(index);
      assert.ok(gap>.145&&gap<=.097+.094);
      low=Math.min(low,gap);
      high=Math.max(high,gap);
    }
    if(i===0)rest=mesh.localToWorld(index);
    if(i===220)assert.ok(mesh.localToWorld(index).distanceTo(rest)<1e-6);
    assert.deepEqual(positions,geometry.attributes.position.array);
  }
  assert.ok(high-low>.015,'the fingertips move while touching');
});
