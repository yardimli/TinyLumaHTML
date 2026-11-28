import { advancedUI } from './advanced-ui.js';
import { canvasTools } from './canvas-tools.js';
import { lutLoader, lutBrowser } from './lut-library.js';
import { checkpointState, checkpointDimensions, checkpointUI } from './checkpoints.js';
import { defaults, normalizeSettings, groups, parseCube, clamp } from './engine.js';
import { pngMetadata, withMetadata, zip } from './files.js';
const $=id=>document.getElementById(id), frames=[], luts=new Map(), pending=new Map();
for(const item of LUT_CATALOG)luts.set(item.id,item);
const getLut=lutLoader(luts);
let browserLuts, checkpoints;
let advanced, canvasTool, rendering=false, previewPending=false, exporting=false;
let selected=-1,serial=0,revision=0,timer,split=false,splitAt=.5,zoom=1,cropping=false,cropDraft=null,busy=false;
let importVersion=0;
const workerURL=URL.createObjectURL(new Blob([WORKER_SOURCE],{type:'text/javascript'})),worker=new Worker(workerURL);
worker.onmessage=({data:m})=>{const job=pending.get(m.id);if(!job)return;pending.delete(m.id);m.error?job.reject(Error(m.error)):job.resolve(m.pixels);};
worker.onerror=()=>{for(const job of pending.values())job.reject(Error('Image worker stopped. Reload the app and try a smaller image.'));pending.clear();};
const current=()=>frames[selected],say=text=>$('status').textContent=text;
const previewViewport=document.createElement('div');previewViewport.id='previewViewport';
$('viewport').before(previewViewport);previewViewport.append($('viewport'));
const compareLabels=document.createElement('div');compareLabels.id='compareLabels';compareLabels.hidden=true;
compareLabels.innerHTML='<button id="showOriginal" title="Show the entire original comparison image">Original</button><button id="showModified" title="Show the entire modified image">Modified</button>';
previewViewport.append(compareLabels);
function syncCompareLabels(){
  compareLabels.hidden=!split||!current();
  $('showOriginal').setAttribute('aria-pressed',String(splitAt===1));
  $('showModified').setAttribute('aria-pressed',String(splitAt===0));
  $('showOriginal').title=current()?.checkpoints.length?'Show the latest checkpoint before current edits':'Show the entire original image';
}
$('showOriginal').onclick=()=>{splitAt=1;compareView();};
$('showModified').onclick=()=>{splitAt=0;compareView();};
const processingOverlay=document.createElement('div');
processingOverlay.id='processingOverlay';
processingOverlay.hidden=true;
processingOverlay.setAttribute('role','status');
processingOverlay.setAttribute('aria-live','polite');
processingOverlay.innerHTML='<span class="processing-spinner" aria-hidden="true"></span><span id="processingLabel">Applying edits…</span>';
$('stage').append(processingOverlay);
function updateProcessing(){
  const active=!!current()&&(previewPending||rendering||exporting);
  processingOverlay.hidden=!active;
  $('stage').setAttribute('aria-busy',String(active));
  $('processingLabel').textContent=exporting?'Exporting image…':'Applying edits…';
}
async function run(image,settings,task='process'){
  const lut=task==='process'&&settings.lutIntensity>0?await getLut(settings.lut):null;
  return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});worker.postMessage({id,task,pixels:image.data,width:image.width,height:image.height,settings,lut},[image.data.buffer]);});
}
function snapshot(f){return structuredClone(f.settings);}
function commit(f=current()){if(!f)return;canvasTool?.seal(f);const state=checkpointState(f);if(JSON.stringify(state)===JSON.stringify(f.history[f.position]))return;f.history.splice(f.position+1);f.history.push(state);if(f.history.length>60)f.history.shift();f.position=f.history.length-1;sync();}
function change(fn){const f=current();if(!f||busy)return;fn(f.settings);commit(f);sync();schedule();}
for(const [name,items] of Object.entries(groups)){const group=document.createElement('details');group.open=true;const summary=document.createElement('summary');summary.textContent=name.toUpperCase();group.append(summary);for(const [key,label,min=-100,max=100,step=1] of items){const row=document.createElement('label');row.className='slider';row.innerHTML=`${label}<output id="value-${key}">0</output><input aria-label="${label}" id="control-${key}" type="range" min="${min}" max="${max}" step="${step}" value="0">`;const input=row.querySelector('input');input.oninput=()=>{if(!current())return;current().settings[key]=Number(input.value);$('value-'+key).value=input.value;schedule();};input.onchange=()=>commit();input.ondblclick=()=>change(s=>s[key]=defaults()[key]);group.append(row);}$('controls').append(group);}
function sync(){updateProcessing();syncCompareLabels();const f=current(),s=f?.settings||defaults();for(const [key] of Object.values(groups).flat()){$('control-'+key).value=s[key];$('value-'+key).value=s[key];$('control-'+key).disabled=!f||busy;}$('lutIntensity').value=s.lutIntensity;$('lutValue').value=s.lutIntensity+'%';$('filename').textContent=f?.file.name||'Untitled session';$('empty').hidden=!!f;$('stage').hidden=!f;for(const id of ['export','exportAll','applyAll','reset','rotate','flip','crop','remove','compare','savePreset','lutIntensity'])$(id).disabled=!f||busy;$('undo').disabled=!f||f.position===0||busy;$('redo').disabled=!f||f.position===f.history.length-1||busy;drawLuts();advanced?.sync();canvasTool?.sync();checkpoints?.sync();}
function filmstrip(){$('filmstrip').replaceChildren();frames.forEach((f,i)=>{const button=document.createElement('button');button.className=i===selected?'selected':'';button.title=f.file.name;button.setAttribute('aria-label','Edit '+f.file.name);const img=new Image();img.src=f.thumb;img.alt=f.file.name;button.append(img);button.onclick=()=>{if(busy)return;canvasTool?.cancel();commit();selected=i;zoom=1;cancelCrop();sync();filmstrip();schedule();};$('filmstrip').append(button);});}
async function checkpointBase(f){
  const stages=structuredClone(f.checkpoints||[]);
  if(!stages.length)return f.image;
  const key=JSON.stringify(stages);
  if(f.checkpointCache?.key===key)return f.checkpointCache.promise;
  const previous=f.checkpointCache;
  const promise=(async()=>{
    let base=f.image,start=0;
    if(previous&&stages.length>previous.stages.length&&JSON.stringify(stages.slice(0,previous.stages.length))===JSON.stringify(previous.stages)){
      base=await previous.promise;start=previous.stages.length;
    }
    for(const stage of stages.slice(start)){
      const canvas=await sourceCanvas({image:base,settings:stage.settings},true),ctx=canvas.getContext('2d');
      const pixels=await run(ctx.getImageData(0,0,canvas.width,canvas.height),stage.settings);
      ctx.putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0);base=canvas;
    }
    return base;
  })();
  f.checkpointCache={key,stages,promise};
  try{return await promise;}catch(error){if(f.checkpointCache?.key===key)f.checkpointCache=null;throw error;}
}
async function sourceCanvas(f,full=false,healed=true){
  if(f.checkpoints?.length){
    const key=JSON.stringify(f.checkpoints),settings=snapshot(f),base=await checkpointBase(f);
    if(f.checkpointSource?.key!==key)f.checkpointSource={key,image:base};
    return sourceCanvas(Object.assign(f.checkpointSource,{settings}),full,healed);
  }
  const s=snapshot(f),c=s.crop||{x:0,y:0,w:1,h:1};let base=f.image;
  if(healed&&s.spots.length){
    const scale=full?1:Math.min(1,1400/Math.max(f.image.width,f.image.height)),bw=Math.max(1,Math.round(f.image.width*scale)),bh=Math.max(1,Math.round(f.image.height*scale)),key=JSON.stringify([bw,bh,s.spots]);
    if(f.healCache?.key===key)base=f.healCache.canvas;else{const raw=document.createElement('canvas');raw.width=bw;raw.height=bh;const ctx=raw.getContext('2d',{willReadFrequently:true});ctx.drawImage(f.image,0,0,bw,bh);const healedPixels=await run(ctx.getImageData(0,0,bw,bh),s,'heal');ctx.putImageData(new ImageData(healedPixels,bw,bh),0,0);base=raw;if(!full)f.healCache={key,canvas:raw};}
  }
  const sw=Math.max(1,Math.round(f.image.width*c.w)),sh=Math.max(1,Math.round(f.image.height*c.h)),factor=full?1:Math.min(1,1400/Math.max(sw,sh)),w=Math.max(1,Math.round(sw*factor)),h=Math.max(1,Math.round(sh*factor)),canvas=document.createElement('canvas'),odd=s.rotation%180!==0;
  canvas.width=odd?h:w;canvas.height=odd?w:h;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(s.rotation*Math.PI/180);ctx.scale(s.flip?-1:1,1);ctx.drawImage(base,Math.round(base.width*c.x),Math.round(base.height*c.y),Math.max(1,Math.round(base.width*c.w)),Math.max(1,Math.round(base.height*c.h)),-w/2,-h/2,w,h);return canvas;
}
function schedule(){revision++;previewPending=!!current();updateProcessing();clearTimeout(timer);timer=setTimeout(render,90);}
async function render(){
  const f=current();if(!f){previewPending=false;updateProcessing();return;}if(rendering)return;
  const version=revision,settings=snapshot(f);rendering=true;updateProcessing();
  try {
    say('Rendering preview…');
    const src=await sourceCanvas(f),original=await sourceCanvas(f,false,false);
    if(version!==revision||f!==current())return;
    const ctx=src.getContext('2d'),result=await run(ctx.getImageData(0,0,src.width,src.height),settings);
    if(version!==revision||f!==current())return;
    for(const id of ['before','after']){$(id).width=src.width;$(id).height=src.height;}
    $('before').getContext('2d').drawImage(original,0,0);
    $('after').getContext('2d').putImageData(new ImageData(result,src.width,src.height),0,0);
    fit();compareView();histogram(result);canvasTool?.setPreview(result,src.width,src.height);
    $('dimensions').textContent=`${f.image.width} × ${f.image.height} original · ${frames.length} image${frames.length===1?'':'s'}`;
    if(!busy)say('Preview ready · export renders at full resolution');
  }catch(e){say(e.message);}finally{
    rendering=false;
    // Coalesce rapid changes into one latest preview instead of queuing stale jobs.
    previewPending=version!==revision&&!!current();
    if(previewPending){clearTimeout(timer);timer=setTimeout(render,0);}
    updateProcessing();
  }
}
function fit(){if(!current())return;const w=$('after').width,h=$('after').height,v=$('viewport'),scale=Math.min((v.clientWidth-48)/w,(v.clientHeight-48)/h)*zoom;$('stage').style.width=Math.max(1,w*scale)+'px';$('stage').style.height=Math.max(1,h*scale)+'px';$('fit').textContent=zoom===1?'Fit':Math.round(scale*100)+'%';}
new ResizeObserver(fit).observe($('viewport'));
function compareView(){syncCompareLabels();$('after').style.clipPath=split?`inset(0 0 0 ${splitAt*100}%)`:'';$('before').style.visibility=split?'visible':'hidden';$('before').style.clipPath=split?`inset(0 ${(1-splitAt)*100}% 0 0)`:'';$('divider').hidden=!split;$('divider').style.left=splitAt*100+'%';$('compare').classList.toggle('selected',split);browserLuts?.sync();}
$('compare').onclick=()=>{split=!split;compareView();};$('divider').onpointerdown=e=>{e.stopPropagation();const el=$('divider');el.setPointerCapture(e.pointerId);el.onpointermove=e=>{const rect=$('stage').getBoundingClientRect();splitAt=clamp((e.clientX-rect.left)/rect.width);compareView();};el.onpointerup=()=>el.onpointermove=null;};
function histogram(data){const ctx=$('histogram').getContext('2d'),bins=Array.from({length:3},()=>new Uint32Array(256));for(let i=0;i<data.length;i+=16)if(data[i+3])for(let c=0;c<3;c++)bins[c][data[i+c]]++;const max=Math.max(1,...bins.flatMap(x=>Array.from(x)));ctx.clearRect(0,0,256,90);ctx.globalCompositeOperation='screen';['#ad4949','#4a9968','#4d80ba'].forEach((color,c)=>{ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,90);for(let x=0;x<256;x++)ctx.lineTo(x,90-bins[c][x]/max*85);ctx.lineTo(255,90);ctx.fill();});ctx.globalCompositeOperation='source-over';}
async function load(files,startup=false){if(busy)return;if(!startup)importVersion++;canvasTool?.cancel();busy=true;sync();let count=0,errors=[];for(const file of files){if(!file.type.startsWith('image/')&&!/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)){errors.push(file.name+': unsupported image');continue;}let url;try{say('Opening '+file.name);url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();if(image.width*image.height>40_000_000)throw Error('image exceeds the 40 megapixel memory limit');const t=document.createElement('canvas');t.width=100;t.height=100;t.getContext('2d').drawImage(image,0,0,100,100);const settings=defaults();frames.push({file,image,url,thumb:t.toDataURL('image/jpeg',.7),settings,checkpoints:[],checkpointNumber:0,history:[{settings:structuredClone(settings),checkpoints:[]}],position:0});count++;}catch(e){if(url)URL.revokeObjectURL(url);errors.push(file.name+': '+e.message);}}busy=false;if(count){selected=frames.length-count;zoom=1;sync();filmstrip();schedule();}else sync();if(errors.length){if(startup)say('Startup image could not be opened · open or drop an image to begin');else alert(errors.join('\n'));}}
$('open').onclick=$('browse').onclick=()=>$('files').click();$('files').onchange=e=>{load([...e.target.files]);e.target.value='';};window.addEventListener('dragover',e=>{e.preventDefault();$('viewport').classList.add('dragging');});window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('viewport').classList.remove('dragging');});window.addEventListener('drop',e=>{e.preventDefault();$('viewport').classList.remove('dragging');load([...e.dataTransfer.files]);});
$('reset').onclick=()=>change(s=>Object.assign(s,defaults()));$('rotate').onclick=()=>change(s=>s.rotation=(s.rotation+90)%360);$('flip').onclick=()=>change(s=>s.flip=!s.flip);
function undo(direction){const f=current();if(!f||busy)return;canvasTool?.cancel();commit(f);f.position=clamp(f.position+direction,0,f.history.length-1);const state=structuredClone(f.history[f.position]);f.settings=normalizeSettings(state.settings);f.checkpoints=state.checkpoints;cancelCrop();sync();schedule();}
$('undo').onclick=()=>undo(-1);$('redo').onclick=()=>undo(1);$('zoomIn').onclick=()=>{zoom=Math.min(8,zoom*1.25);fit();};$('zoomOut').onclick=()=>{zoom=Math.max(.25,zoom/1.25);fit();};$('fit').onclick=()=>{zoom=1;fit();};$('remove').onclick=()=>{if(!current()||busy)return;canvasTool?.cancel();revision++;const [f]=frames.splice(selected,1);URL.revokeObjectURL(f.url);selected=Math.min(selected,frames.length-1);cancelCrop();sync();filmstrip();if(current())schedule();else say('Ready when you are');};
function cancelCrop(){cropping=false;cropDraft=null;$('cropActions').hidden=true;$('cropBox').hidden=true;$('stage').classList.remove('cropping');}
$('crop').onclick=()=>{if(!current())return;canvasTool?.cancel();if(current().settings.rotation||current().settings.flip){say('Reset rotation and flip before selecting a crop.');return;}cropping=true;split=false;compareView();$('cropActions').hidden=false;$('stage').classList.add('cropping');};$('cropCancel').onclick=cancelCrop;$('cropReset').onclick=()=>{change(s=>s.crop=null);cancelCrop();};
$('stage').onpointerdown=e=>{if(!cropping)return;const rect=$('stage').getBoundingClientRect(),start={x:clamp((e.clientX-rect.left)/rect.width),y:clamp((e.clientY-rect.top)/rect.height)},stage=$('stage');stage.setPointerCapture(e.pointerId);stage.onpointermove=e=>{const x=clamp((e.clientX-rect.left)/rect.width),y=clamp((e.clientY-rect.top)/rect.height);cropDraft={x:Math.min(start.x,x),y:Math.min(start.y,y),w:Math.abs(x-start.x),h:Math.abs(y-start.y)};const box=$('cropBox');box.hidden=false;for(const [key,value] of Object.entries({left:cropDraft.x,top:cropDraft.y,width:cropDraft.w,height:cropDraft.h}))box.style[key]=value*100+'%';};stage.onpointerup=()=>stage.onpointermove=null;};
$('cropApply').onclick=()=>{if(!cropDraft||cropDraft.w<.01||cropDraft.h<.01){say('Select a larger crop rectangle.');return;}change(s=>{const old=s.crop||{x:0,y:0,w:1,h:1};s.crop={x:old.x+cropDraft.x*old.w,y:old.y+cropDraft.y*old.h,w:old.w*cropDraft.w,h:old.h*cropDraft.h};});cancelCrop();};
const builtin={clean:{texture:25,clarity:15,sharpen:20,vibrance:12},film:{temp:18,contrast:12,blacks:15,saturation:-10,grain:20,vignette:20},mono:{saturation:-100,contrast:25,clarity:15,grain:15},soft:{contrast:-15,glow:30,shadows:15}};
$('preset').onchange=e=>{const preset=builtin[e.target.value];if(preset)change(s=>Object.assign(s,defaults(),preset,{crop:s.crop,rotation:s.rotation,flip:s.flip,spots:s.spots}));e.target.value='';};let saved={};try{saved=JSON.parse(localStorage.getItem('tinyluma-presets')||'{}');}catch{};
function drawPresets(){$('savedPresets').replaceChildren();for(const [name,value] of Object.entries(saved)){const b=document.createElement('button');b.textContent=name;b.onclick=()=>change(s=>Object.assign(s,defaults(),value,{lut:null,spots:s.spots,crop:s.crop,rotation:s.rotation,flip:s.flip}));$('savedPresets').append(b);}}
$('savePreset').onclick=()=>{const name=prompt('Preset name');if(!name?.trim())return;saved[name.trim()]=snapshot(current());try{localStorage.setItem('tinyluma-presets',JSON.stringify(saved));say('Preset saved locally');}catch{say('Browser storage unavailable; preset kept for this session.');}drawPresets();};
$('applyAll').onclick=()=>{const source=snapshot(current());for(const f of frames){const {crop,rotation,flip,spots}=f.settings;f.settings={...structuredClone(source),crop,rotation,flip,spots};commit(f);}say('Adjustments applied to all images; individual crops retained.');};
function drawLuts(){browserLuts?.sync();}
$('importLut').onclick=()=>$('lutFiles').click();$('lutFiles').onchange=async e=>{for(const file of e.target.files){try{const data=parseCube(await file.text()),id=crypto.randomUUID();luts.set(id,{name:file.name.replace(/\.cube$/i,''),path:'Imported/'+file.name,data});}catch(err){alert(file.name+': '+err.message);}}e.target.value='';browserLuts?.refresh();advanced?.sync();canvasTool?.sync();};$('lutIntensity').oninput=e=>{if(!current())return;current().settings.lutIntensity=Number(e.target.value);$('lutValue').value=e.target.value+'%';browserLuts?.sync();schedule();};$('lutIntensity').onchange=()=>commit();$('quality').oninput=e=>$('qualityValue').value=e.target.value+'%';$('format').onchange=()=>{$('quality').disabled=$('format').value==='png';$('metadata').disabled=$('format').value!=='png';};$('format').onchange();
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function exportFrame(f,format,quality,keep){const canvas=await sourceCanvas(f,true),ctx=canvas.getContext('2d'),pixels=await run(ctx.getImageData(0,0,canvas.width,canvas.height),snapshot(f));ctx.putImageData(new ImageData(pixels,canvas.width,canvas.height),0,0);if(format==='jpeg'){ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}let blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/'+format,quality));if(!blob||blob.type!=='image/'+format)throw Error('This browser cannot encode '+format+'. Choose PNG instead.');if(format==='png'&&keep)blob=await withMetadata(blob,pngMetadata(await f.file.arrayBuffer()));const name=f.file.name.replace(/\.[^.]+$/,'')+'_edited.'+(format==='jpeg'?'jpg':format);return {blob,name};}
async function exportImages(all){if(!current()||busy)return;canvasTool?.apply();busy=true;exporting=true;sync();const format=$('format').value,quality=Number($('quality').value)/100,keep=$('metadata').checked;try{const targets=all?[...frames]:[current()],results=[];for(let i=0;i<targets.length;i++){say(`Exporting ${i+1} / ${targets.length} at full resolution…`);const entry=await exportFrame(targets[i],format,quality,keep);if(all)entry.name=String(i+1).padStart(3,'0')+'_'+entry.name;results.push(entry);}if(all)download(await zip(results),'TinyLuma-edited.zip');else download(results[0].blob,results[0].name);say('Export ready · download started');}catch(e){say('Export failed: '+e.message);}finally{busy=false;exporting=false;sync();}}
$('export').onclick=()=>exportImages(false);$('exportAll').onclick=()=>exportImages(true);
window.onkeydown=e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||busy||e.target.closest('#lutBrowser')&&e.key!=='\\')return;if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();undo(e.key.toLowerCase()==='y'||e.shiftKey?1:-1);return;}if(e.key==='\\')$('compare').click();if(e.key.toLowerCase()==='j')canvasTool?.toggleHeal();if(e.key.toLowerCase()==='w')canvasTool?.toggleWB();if(e.key.toLowerCase()==='c')$('crop').click();if(e.key==='Escape'){cancelCrop();canvasTool?.cancel();}if(e.key==='Enter'&&!cropping)canvasTool?.apply();if(e.key==='Enter'&&cropping)$('cropApply').click();if(['ArrowLeft','ArrowRight'].includes(e.key)&&frames.length){canvasTool?.cancel();commit();selected=(selected+(e.key==='ArrowRight'?1:-1)+frames.length)%frames.length;cancelCrop();sync();filmstrip();schedule();}if(e.key==='Delete')$('remove').click();};
advanced=advancedUI({current,change,schedule,commit,isBusy:()=>busy});
canvasTool=canvasTools({current,change,schedule,commit,sync,isBusy:()=>busy,cancelCrop,sourceCanvas,inputDimensions:()=>checkpointDimensions(current()),inputImage:checkpointBase,setCompareOff:()=>{split=false;compareView();}});
browserLuts=lutBrowser({entries:luts,current,change,isBusy:()=>busy,compare:()=>split});
checkpoints=checkpointUI({current,isBusy:()=>busy,save:()=>{
  const f=current();if(!f||busy)return;
  canvasTool?.apply();cancelCrop();commit(f);
  f.checkpoints.push({id:crypto.randomUUID(),name:'Checkpoint '+(++f.checkpointNumber),settings:snapshot(f)});
  f.settings=defaults();commit(f);sync();schedule();
},remove:id=>{
  const f=current();if(!f||busy)return;
  canvasTool?.apply();cancelCrop();commit(f);
  f.checkpoints=f.checkpoints.filter(stage=>stage.id!==id);
  if(!f.checkpoints.length){f.checkpointCache=null;f.checkpointSource=null;}
  commit(f);sync();schedule();
}});
drawPresets();sync();
async function loadStartupImage(){
  if(!/^https?:$/.test(location.protocol))return;
  const name='pexels-anastasia-shuraeva-8074612.jpg';
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetch(new URL('../'+name,document.baseURI),{signal:controller.signal});
    if(!response.ok)throw Error('HTTP '+response.status);
    const blob=await response.blob();
    // A user import takes priority over a startup request still in flight.
    if(importVersion||frames.length||busy)return;
    await load([new File([blob],name,{type:'image/jpeg'})],true);
  }catch(error){if(!importVersion&&!frames.length)say('Startup image unavailable · open or drop an image to begin');}
  finally{clearTimeout(timeout);}
}
loadStartupImage();










