import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import http from 'node:http';
const server=http.createServer(async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await readFile('dist/index.html'));});
await new Promise(resolve=>server.listen(5181,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[],requests=[];
await mkdir('test-results',{recursive:true});
try {
  const context=await browser.newContext({viewport:{width:1600,height:1050},acceptDownloads:true});
  await context.route('**/pexels-anastasia-shuraeva-8074612.jpg',route=>route.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
  await page.goto('about:blank');
  const image=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=256;c.height=192;const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,256,192);g.addColorStop(0,'#000');g.addColorStop(.5,'#a57f61');g.addColorStop(1,'white');ctx.fillStyle=g;ctx.fillRect(0,0,256,192);['red','lime','blue'].forEach((v,i)=>{ctx.fillStyle=v;ctx.fillRect(20+i*50,20,40,40);});ctx.fillStyle='white';ctx.fillRect(210,70,8,8);ctx.fillStyle='#603b24';ctx.fillRect(125,95,5,5);ctx.clearRect(0,180,10,12);return c.toDataURL().split(',')[1];}),'base64');
  await page.goto('http://127.0.0.1:5181/');
  await page.locator('#files').setInputFiles([{name:'fixture.png',mimeType:'image/png',buffer:image},{name:'second.png',mimeType:'image/png',buffer:image}]);
  async function ready(){await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Preview ready'),{},{timeout:60000});assert.deepEqual(errors,[]);}
  async function settled(){await page.waitForTimeout(150);await ready();}
  async function adjust(id,value){await page.locator('#'+id).evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},String(value));await settled();}
  const pixels=()=>page.locator('#after').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data));
  await ready();const original=await pixels();assert.equal(await page.locator('#filmstrip button').count(),2);
  await adjust('control-exposure',1);assert.notDeepEqual(await pixels(),original);await page.locator('#undo').click();await settled();assert.deepEqual(await pixels(),original);await page.locator('#redo').click();await settled();
  await page.locator('#reset').click();await settled();
  await page.getByText('TONE CURVES',{exact:true}).click();const cr=await page.locator('#curveEditor').boundingBox();await page.mouse.click(cr.x+cr.width*.5,cr.y+cr.height*.3);await settled();assert.notDeepEqual(await pixels(),original);await page.locator('#resetCurve').click();await settled();
  await page.getByText('COLOR MIXER · 8 BANDS',{exact:true}).click();await adjust('hslSaturation',-100);assert.notDeepEqual(await pixels(),original);await adjust('hslSaturation',0);
  await page.getByText('COLOR GRADING',{exact:true}).click();await adjust('grade-shadows-sat',65);await adjust('grade-shadows-hue',220);assert.notDeepEqual(await pixels(),original);await adjust('grade-shadows-sat',0);
  const wheel=page.locator('#wheel-global');await wheel.scrollIntoViewIfNeeded();const wr=await wheel.boundingBox();await page.mouse.click(wr.x+wr.width*.7,wr.y+wr.height*.5);await settled();assert.ok(Number(await page.locator('#grade-global-sat').inputValue())>0);
  await page.locator('#reset').click();await settled();
  await page.getByText('NOISE REDUCTION',{exact:true}).click();await adjust('noise-luma',70);await adjust('noise-chroma',60);await adjust('noise-detail',80);
  for(const [id,v] of [['texture',30],['detail_masking',80],['grain',40],['grain_size',70],['grain_roughness',50],['flare',70]])await adjust('control-'+id,v);
  await page.locator('#whiteBalance').click();let box=await page.locator('#stage').boundingBox();await page.mouse.click(box.x+box.width*.6,box.y+box.height*.6);await settled();assert.ok(Math.abs(Number(await page.locator('#control-temp').inputValue()))>0);
  await page.locator('#reset').click();await settled();
  for(const kind of ['texture','proximity','content']){
    const before=await pixels();await page.locator('#heal').click();await page.locator('#healKind').selectOption(kind);await page.locator('#brushSize').fill('18');box=await page.locator('#stage').boundingBox();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*.52,box.y+box.height*.52,{steps:3});await page.mouse.up();await settled();assert.notDeepEqual(await pixels(),before,kind+' modifies pixels');await page.locator('#healCancel').click();await settled();assert.deepEqual(await pixels(),before,kind+' cancel restores pixels');
  }
  await page.locator('#heal').click();await page.locator('#brushSize').fill('18');box=await page.locator('#stage').boundingBox();await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5);await settled();await page.locator('#healApply').click();const healed=await pixels();assert.deepEqual(await page.locator('#before').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)),original,'comparison retains unhealed source');await page.locator('#undo').click();await settled();assert.deepEqual(await pixels(),original);await page.locator('#redo').click();await settled();assert.deepEqual(await pixels(),healed);
  await page.locator('#clipHighlights').click();assert.notDeepEqual(await pixels(),healed);await page.locator('#clipShadows').click();
  const downloadPromise=page.waitForEvent('download');await page.locator('#export').click();const download=await downloadPromise;const downloaded=await readFile(await download.path());assert.deepEqual([...downloaded.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  await page.locator('#clipHighlights').click();await page.locator('#clipShadows').click();
  const check=await context.newPage();check.on('pageerror',e=>errors.push(e.message));await check.goto(pathToFileURL(path.resolve('dist/index.html')).href);await check.locator('#files').setInputFiles({name:'export.png',mimeType:'image/png',buffer:downloaded});await check.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Preview ready'));const exported=await check.locator('#after').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data));assert.deepEqual(exported,healed,'export matches preview on unscaled fixture; clipping overlay excluded');await check.close();
  await page.locator('#rotate').click();await settled();assert.deepEqual(await page.locator('#after').evaluate(c=>[c.width,c.height]),[192,256]);await page.locator('#compare').click();assert.equal(await page.locator('#divider').isVisible(),true);
  const zipPromise=page.waitForEvent('download');await page.locator('#exportAll').click();const batch=await zipPromise;const zip=await readFile(await batch.path());assert.equal(zip.readUInt32LE(0),0x04034b50);assert.equal(zip.readUInt16LE(zip.length-14),2);
  await page.screenshot({path:'test-results/editor-desktop.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'test-results/editor-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile layout fits viewport');
  await page.setViewportSize({width:1600,height:1050});
  // Crop and re-edit healed content; verify full-res export rather than preview dimensions.
  await page.locator('#reset').click();await settled();
  const large=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1600;c.height=1000;const ctx=c.getContext('2d');const g=ctx.createLinearGradient(0,0,1600,1000);g.addColorStop(0,'#42372d');g.addColorStop(1,'#c7b9a4');ctx.fillStyle=g;ctx.fillRect(0,0,1600,1000);ctx.fillStyle='#222';ctx.fillRect(795,495,10,10);return c.toDataURL().split(',')[1];}),'base64');
  await page.locator('#files').setInputFiles({name:'full-resolution.png',mimeType:'image/png',buffer:large});await settled();assert.equal(await page.locator('#after').evaluate(c=>c.width),1400);
  await context.setOffline(true);
  await page.locator('#heal').click();await page.locator('#brushSize').fill('30');await page.locator('#healKind').selectOption('content');box=await page.locator('#stage').boundingBox();await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5);await settled();await page.locator('#healApply').click();
  const fullPromise=page.waitForEvent('download');await page.locator('#export').click();const full=await fullPromise,fullBytes=await readFile(await full.path());assert.equal(fullBytes.readUInt32BE(16),1600);assert.equal(fullBytes.readUInt32BE(20),1000);
  await page.locator('#crop').click();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));box=await page.locator('#stage').boundingBox();await page.mouse.move(box.x+box.width*.25,box.y+box.height*.25);await page.mouse.down();await page.mouse.move(box.x+box.width*.75,box.y+box.height*.75,{steps:4});await page.mouse.up();await page.locator('#cropApply').click();await settled();const cropped=await page.locator('#after').evaluate(c=>[c.width,c.height]);assert.ok(Math.abs(cropped[0]-800)<=3&&Math.abs(cropped[1]-500)<=3,JSON.stringify({cropped,box}));
  await page.locator('#rotate').click();await settled();await page.locator('#flip').click();await settled();
  await page.locator('#heal').click();box=await page.locator('#stage').boundingBox();await page.mouse.click(box.x+box.width*.3,box.y+box.height*.4);await settled();await page.locator('#healApply').click();
  await page.locator('#format').selectOption('jpeg');const jpgPromise=page.waitForEvent('download');await page.locator('#export').click();const jpg=await jpgPromise,jpgBytes=await readFile(await jpg.path());assert.equal(jpgBytes.readUInt16BE(0),0xffd8);
  await page.locator('#format').selectOption('webp');const webpPromise=page.waitForEvent('download');await page.locator('#export').click();const webp=await webpPromise,webpBytes=await readFile(await webp.path());assert.equal(webpBytes.toString('ascii',8,12),'WEBP');
  assert.deepEqual(errors,[],'no browser runtime errors');assert.equal(requests.filter(u=>/^https?:/.test(u)&&!u.startsWith('http://127.0.0.1:5181')).length,0,'no external requests');
  console.log('PASS: built HTTP and file:// app; import, curves, HSL, grading wheels, noise, masking, grain, flare, WB, all healing modes, cancellation/history, clipping, offline full-resolution PNG/JPEG/WebP, crop/rotate/flip, comparison, ZIP, mobile; no external requests or runtime errors.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}


