import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,groups,processPixels,linear,srgb,toLab,fromLab,light,parseCube,sampleLut} from '../src/engine.js';
import {crc32,pngMetadata,withMetadata,zip} from '../src/files.js';
test('sRGB and Oklab reference values and round trips',()=>{
  assert.ok(Math.abs(linear(.5)-.21404114)<1e-7);
  for(const rgb of [[0,0,0],[1,1,1],[1,0,0],[0,1,0],[0,0,1],[.18,.42,.77]]){const back=fromLab(...toLab(...rgb));rgb.forEach((v,i)=>assert.ok(Math.abs(back[i]-v)<1e-6));}
  for(let i=0;i<=255;i++)assert.ok(Math.abs(srgb(linear(i/255))-i/255)<1e-7);
});
test('neutral settings preserve RGB bytes and alpha',()=>{
  const pixels=Uint8ClampedArray.from({length:16*16*4},(_,i)=>(i*37)%256);
  const out=processPixels(pixels,16,16,defaults());
  assert.deepEqual(out,pixels);
});
test('light controls have expected direction and native exposure mapping',()=>{
  const neutral=toLab(.18,.18,.18),base=defaults();
  assert.ok(light(neutral,{...base,exposure:1})[0]>neutral[0]);
  assert.ok(light(neutral,{...base,brightness:50})[0]>neutral[0]);
  assert.ok(light([.25,0,0],{...base,shadows:50})[0]>.25);
  assert.ok(light([.8,0,0],{...base,highlights:-50})[0]<.8);
  assert.ok(Math.abs(light(neutral,{...base,exposure:5})[0]/neutral[0]-2**(5/3))<1e-8);
});
test('every adjustment changes a varied image and keeps alpha',()=>{
  const input=new Uint8ClampedArray(32*24*4);for(let i=0;i<32*24;i++){input.set([(i*17)%256,(i*31)%256,(i*53)%256,128],i*4);}
  for(const [key,,,max=100] of Object.values(groups).flat()){
    const s={...defaults()};if(key==='detail_masking')s.sharpen=50;if(key==='grain_size'||key==='grain_roughness')s.grain=60;
    const base=processPixels(input,32,24,s),out=processPixels(input,32,24,{...s,[key]:max});
    // Flares require a bright linear-light source, covered by the flare-specific test.
    if(key!=='flare')assert.notDeepEqual(out,base,key);for(let i=3;i<out.length;i+=4)assert.equal(out[i],128,key);
  }
});
const identity='LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1';
test('CUBE interpolation, domain, boundaries and malformed rejection',()=>{
  assert.deepEqual(parseCube(identity+'\n0 0 0'),parseCube(identity),'ignore trailing rows like native Rust');
  const lut=parseCube(identity);const value=[.13,.46,.81];sampleLut(lut,value).forEach((v,i)=>assert.ok(Math.abs(v-value[i])<1e-12));
  assert.deepEqual(sampleLut(lut,[-1,2,1]),[0,1,1]);
  const domain=parseCube('DOMAIN_MIN -1 -1 -1\nDOMAIN_MAX 1 1 1\n'+identity);assert.deepEqual(sampleLut(domain,[0,0,0]),[.5,.5,.5]);
  for(const text of ['LUT_3D_SIZE 100',identity.replace('1 1 1','NaN 1 1'),'LUT_1D_SIZE 2', 'DOMAIN_MAX 0 0 0\n'+identity])assert.throws(()=>parseCube(text));
});
function chunk(type,data){const out=new Uint8Array(data.length+12),v=new DataView(out.buffer);v.setUint32(0,data.length);out.set(new TextEncoder().encode(type),4);out.set(data,8);v.setUint32(out.length-4,crc32(out.subarray(4,-4)));return out;}
test('PNG metadata opt-in preserves raw text, excludes stale EXIF',async()=>{
  const signature=new Uint8Array([137,80,78,71,13,10,26,10]),ihdr=chunk('IHDR',new Uint8Array(13)),text=chunk('tEXt',new TextEncoder().encode('workflow\0{"nodes":[]}')),exif=chunk('eXIf',new Uint8Array(4)),end=chunk('IEND',new Uint8Array());
  const source=new Blob([signature,ihdr,text,exif,end]),chunks=pngMetadata(await source.arrayBuffer());assert.equal(chunks.length,1);assert.deepEqual(chunks[0],text);
  const clean=new Blob([signature,ihdr,end],{type:'image/png'});assert.equal(pngMetadata(await clean.arrayBuffer()).length,0);
  const copied=await withMetadata(clean,chunks);assert.deepEqual(pngMetadata(await copied.arrayBuffer()),chunks);
  assert.deepEqual(pngMetadata(new Uint8Array([1,2,3]).buffer),[]);
});
test('ZIP headers, UTF-8 names, CRC and directory offsets',async()=>{
  assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
  const result=await zip([{name:'測試.png',blob:new Blob(['abc'])},{name:'second.png',blob:new Blob(['xyz'])}]);const data=await result.arrayBuffer(),v=new DataView(data),tail=data.byteLength-22;
  assert.equal(v.getUint32(0,true),0x04034b50);assert.equal(v.getUint16(6,true),0x800);assert.equal(v.getUint16(tail+8,true),2);assert.equal(v.getUint32(v.getUint32(tail+16,true),true),0x02014b50);
});

