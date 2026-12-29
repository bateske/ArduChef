// Check the actual placement of the controls, including changes of recipe,
// even when the whole window is too short to show the complete page.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {featured} from '../web/catalog.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const target=process.argv[2]?new URL(process.argv[2]):pathToFileURL(resolve('build/ArduChef.html'));
if(process.argv[2])assert.ok(['127.0.0.1','localhost'].includes(target.hostname));
target.hash='banana-bread';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
try {
  const page=await browser.newPage({reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('ArduChef.tour.v1','done'));
  if(target.protocol==='file:')await page.context().setOffline(true);
  await page.goto(target.href);
  await page.waitForFunction(()=>!document.body.inert&&document.querySelector('#name')?.textContent);
  await page.evaluate(()=>document.fonts.ready);
  for(const [width,height] of [[861,660],[1024,768],[1366,768],[1440,900],[1920,1080],[2560,1440]]) {
    await page.setViewportSize({width,height});
    const result=await page.evaluate(titles=>{
      const $=s=>document.querySelector(s);
      const rect=s=>$(s).getBoundingClientRect();
      const places=()=>['#hero','#shuffle','#previous','#following','#add','#more','footer']
        .flatMap(s=>[rect(s).left,rect(s).top,rect(s).width,rect(s).height]);
      const start=places(),paper=$('.paper');
      let scrollable=0;
      for(const title of titles){
        const fail=reason=>{throw Error(innerWidth+'×'+innerHeight+' '+title+' · '+reason);};
        if($('#name').textContent!==title)fail('lost title');
        for(const tab of ['#items','#directions']){
          if(tab==='#directions')$(tab).click();
          if(paper.scrollTop!==0)fail('did not start at the top');
          if(paper.clientHeight<82||paper.scrollWidth>paper.clientWidth+1)fail('squeezed reading area '+paper.clientHeight);
          if(places().some((v,i)=>Math.abs(v-start[i])>.2))fail('changing dish or tab moved a control');
          if(document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth)
            fail('document scrolls');
          if(rect('footer').bottom>innerHeight+1||rect('#add').bottom>=rect('#more').top)fail('unreachable footer or buttons');
          for(const label of document.querySelectorAll('#suggestions .card>span')){
            const box=label.getBoundingClientRect(),card=label.parentElement.getBoundingClientRect();
            if(box.top<card.top||box.bottom>card.bottom||box.right>card.right)fail('cropped suggestion '+label.textContent);
          }
          if(paper.scrollHeight>paper.clientHeight+2){
            scrollable++;
            if($('#moreLines').hidden)fail('missing scroll control');
            paper.scrollTop=paper.scrollHeight;
            if(rect('#lines').bottom>rect('.paper').bottom+1||window.scrollY!==0)fail('cannot reach end');
          }
        }
        $('#following').click();
      }
      return scrollable;
    },featured.map(r=>r.title));
    assert.ok(result>0);
    console.log(width+'×'+height+' · stable across 100 dishes and both tabs, '+result+' scrollable lists');
  }
  await page.setViewportSize({width:1200,height:575});
  await page.evaluate(()=>window.scrollTo(0,80));
  const point=await page.locator('#following').boundingBox();
  const y=await page.evaluate(()=>window.scrollY);
  assert.ok(y>0);
  for(const title of ['Pancakes','Potato Salad','Oatmeal Raisin Cookies']){
    await page.mouse.click(point.x+point.width/2,point.y+point.height/2);
    assert.equal(await page.textContent('#name'),title);
    assert.equal(await page.evaluate(()=>window.scrollY),y);
  }
  await page.setViewportSize({width:1366,height:768});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('#following').hover();
  await page.waitForSelector('body.gloved');
  for(const tab of ['#items','#directions']){
    await page.locator(tab).click();
    const input=page.locator('#lines input').first();
    await input.hover();
    assert.ok(await input.evaluate(e=>document.body.classList.contains('gloved')&&
      !document.querySelector('#gloveCanvas').hidden&&getComputedStyle(e).cursor==='none'));
    await input.click();
    assert.ok(await input.isChecked());
  }
  await page.click('#search');
  await page.locator('#query').hover();
  assert.ok(await page.locator('#gloveCanvas').isHidden());
  assert.deepEqual(errors,[]);
  console.log('Repeated clicks while scrolled, checkbox glove and native text editing passed.');
}finally{await browser.close();}
