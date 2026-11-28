import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';


import {staticServer} from '../scripts/static-server.mjs';
const server=staticServer('.');
await new Promise(r=>server.listen(5182,'127.0.0.1',r));
const browser=await chromium.launch({channel:'msedge',headless:true});
await mkdir('test-results',{recursive:true});
try {
  for(const url of [process.env.LUT_TEST_URL||'http://127.0.0.1:5182/dist/']) {
    const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
    await page.route('**/pexels-anastasia-shuraeva-8074612.jpg',route=>route.abort());
  await page.goto(url);
    const image=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,320,240);g.addColorStop(0,'#2b465a');g.addColorStop(1,'#e0ad84');ctx.fillStyle=g;ctx.fillRect(0,0,320,240);return c.toDataURL().split(',')[1];}),'base64');
    await page.locator('#files').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:image});
    const ready=async()=>{await page.waitForTimeout(150);await page.waitForFunction(()=>document.querySelector('#processingOverlay').hidden&&document.querySelector('#status').textContent.startsWith('Preview ready'));};
    const pixels=()=>page.locator('#after').evaluate(c=>c.toDataURL());
    await ready();const original=await pixels();
    await page.locator('#browseLuts').click();
    assert.match(await page.locator('#lutCount').textContent(),/1096/);
    await page.locator('[data-folder="/Balanced"] > summary').click();
    await page.locator('[data-folder="/Balanced/New folder"] > summary').click();
    await page.locator('[data-folder="/Balanced/New folder/asdasdasd"] > summary').click();
    await page.locator('[data-lut-id="bundled:Balanced/New folder/asdasdasd/Broadcast_LUTS (3).cube"]').click();
    await ready();assert.notEqual(await pixels(),original);
    await page.locator('#browserCompare').click();assert.equal(await page.locator('#divider').isVisible(),true);
    assert.equal(await page.locator('#before').evaluate(c=>c.toDataURL()),original);
    const adjust=async value=>{await page.locator('#browserLutIntensity').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));},value);await ready();};
    await adjust('0');assert.equal(await pixels(),original);await adjust('65');assert.notEqual(await pixels(),original);
    await page.locator('#browserLutSearch').fill('Analog_Film_LUTS (1)');
    await page.locator('.lut-entry').click();await ready();assert.notEqual(await pixels(),original);
    await page.locator('#browserLutSearch').fill('Canon/Clog');
    const choices=page.locator('.lut-entry');await choices.nth(0).click();await choices.nth(1).click();await ready();
    assert.equal(await choices.nth(1).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#browserLutIntensity').inputValue(),'65');
    if(url.startsWith('http')) {
      await page.screenshot({path:'test-results/lut-browser-desktop.png'});
      await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,0));
      await page.screenshot({path:'test-results/lut-browser-mobile.png'});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.locator('#browserOriginal').click();await ready();assert.equal(await pixels(),original);
    assert.deepEqual(errors,[]);assert.equal(requests.filter(u=>/^https?:/.test(u)&&new URL(u).origin!==new URL(url).origin).length,0);
    assert.ok(requests.some(u=>u.includes('/luts/')&&u.endsWith('.cube')),'original cubes loaded');
    await page.close();
  }
  console.log('PASS: HTTP original CUBE library, nested folders, search, selection, rapid switching, intensity, compare, mobile, no external requests.');
}finally{await browser.close();await new Promise(r=>server.close(r));}


