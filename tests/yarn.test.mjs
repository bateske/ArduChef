import test from 'node:test';
import assert from 'node:assert/strict';
import {Yarn} from '../web/yarn.js';

const makeBall=(still=false)=>new Yarn(1000,600,160,still,()=>.5);
const tick=(ball,dt=1/60)=>ball.step(dt,ball.catX??ball.width/2,ball.catY??ball.bottom);

test('An off-center grasp follows the pointer across the floor and above its far edge',()=>{
  const ball=makeBall();
  ball.hold(ball.screen.x+8,ball.screen.y-3,0);
  const move=(y,t)=>{
    ball.drag(400,y,t);
    const p=ball.screen;
    assert.ok(Math.abs(p.x-392)<.01&&Math.abs(p.y-(y+3))<.01);
    return p;
  };
  const near=move(480,150),far=move(200,300),high=move(70,450);
  assert.ok(near.r>far.r&&near.ground>far.ground);
  assert.ok(high.lift>far.lift&&high.ground>high.y+high.r);
  for(let i=0;i<300;i++)assert.equal(tick(ball),false,'no batting a held ball');
  assert.deepEqual(ball.screen,high);
  ball.release(0,0,5450,true);
  assert.equal(ball.grip,null);
  assert.equal(ball.vh,0,'cancel must not count as a toss');
});

test('A flick after a slow drag arcs and bounces, while a gentle release rolls along the floor',()=>{
  const launch=duration=>{
    const ball=makeBall();
    ball.hold(ball.screen.x,ball.screen.y,0);
    ball.drag(420,400,5000);
    ball.release(490,340,5000+duration);
    return ball;
  };
  const fast=launch(90),slow=launch(2000);
  const start=fast.screen;
  for(let i=0;i<15;i++){tick(fast);tick(slow);}
  assert.ok(fast.screen.x>slow.screen.x&&fast.screen.ground<slow.screen.ground);
  assert.ok(fast.screen.lift>start.lift&&slow.screen.lift===0);
  assert.ok(fast.screen.dx>0&&fast.screen.dz<0);
  const before=slow.screen.x;
  tick(slow);
  assert.ok(slow.screen.x>before&&slow.screen.lift===0);
  let bounced=false;
  for(let i=0;i<120;i++){
    tick(fast,1/120);
    if(fast.screen.lift===0&&fast.screen.squash>0){
      tick(fast,1/120);
      bounced=fast.screen.lift>0;
      break;
    }
  }
  assert.ok(bounced);
});

test('Biscuit keeps chasing and batting within reach across desktop and phone resizes',()=>{
  const ball=makeBall();
  for(const [width,bottom,size] of [[1366,680,205],[320,337,118],[780,170,111],[600,92,80.6],[2560,1330,205]]){
    ball.resize(width,bottom,size);
    let pats=0,tosses=0;
    for(let i=0;i<1800;i++){
      const contact=tick(ball,[1/30,1/60,1/120][i%3]);
      const {x,y,r,lift,ground}=ball.screen;
      assert.ok(x>=r&&x+r<=width&&y>=r&&y+r<=bottom);
      assert.ok(ground>y&&ground<=bottom&&lift>=0);
      if(contact){
        assert.ok(lift<size*.2&&Math.abs(x-ball.catX)<size*.4);
        assert.ok(Math.abs(Math.max(ground,size+5)-ball.catY)<size*.2);
        if(ball.vh>0)tosses++;
        else pats++;
      }
    }
    assert.ok(pats>0&&tosses>0&&pats+tosses>=10,`chase stalled at ${width}×${bottom}`);
  }
});

test('A tap tosses the yarn, with a single stationary response in reduced motion',()=>{
  for(const still of [false,true]){
    const ball=makeBall(still),{x,y}=ball.screen;
    ball.hold(x,y,0);
    ball.release(x,y,100);
    tick(ball);
    assert.notEqual(ball.screen.x,x);
    if(!still){assert.ok(ball.screen.lift>0);continue;}
    const landing=ball.screen;
    assert.equal(landing.lift,0);
    for(let i=0;i<600;i++)tick(ball);
    assert.equal(ball.hits,1);
    assert.deepEqual(ball.screen,landing);
  }
});
