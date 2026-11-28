import { parseCube } from './engine.js';
export function folderTree(entries,query='') {
  const root={name:'',folders:new Map(),files:[],count:0},needle=query.trim().toLowerCase();
  for(const [id,item] of entries) {
    const filePath=item.path||`Imported/${item.name}.cube`;
    if(needle&&!filePath.toLowerCase().includes(needle))continue;
    const parts=filePath.split('/');let node=root;node.count++;
    for(const name of parts.slice(0,-1)) {
      if(!node.folders.has(name))node.folders.set(name,{name,folders:new Map(),files:[],count:0});
      node=node.folders.get(name);node.count++;
    }
    node.files.push({id,item});
  }
  return root;
}

export function lutLoader(entries,limit=8) {
  const cache=new Map(),loading=new Map();
  async function loadAsset(item) {
    if(location.protocol==='file:')throw Error('Open through Apache or npm run dev to browse the library, or import a .cube file.');
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
    try {
      const response=await fetch(new URL(item.asset,document.baseURI),{signal:controller.signal});
      if(!response.ok)throw Error('HTTP '+response.status);
      const lut=parseCube(await response.text());
      return {...lut,data:Float32Array.from(lut.data.flat())};
    }catch(error){throw Error('Cannot load '+item.path+': '+error.message+'. Check the original file in html-version/luts.');}
    finally{clearTimeout(timeout);}
  }
  return async id=>{
    if(!id)return null;
    const item=entries.get(id);if(!item)throw Error('This LUT is no longer available. Choose another LUT.');
    if(item.data)return item.data; // User-imported LUTs stay in the current session.
    if(cache.has(id)){const data=cache.get(id);cache.delete(id);cache.set(id,data);return data;}
    if(!loading.has(id))loading.set(id,loadAsset(item).then(data=>{
      cache.set(id,data);while(cache.size>limit)cache.delete(cache.keys().next().value);return data;
    }).finally(()=>loading.delete(id)));
    return loading.get(id);
  };
}

export function lutBrowser({entries,current,change,isBusy,compare}) {
  const $=id=>document.getElementById(id),workspace=document.querySelector('.workspace'),right=document.querySelector('.right');
  const panel=document.createElement('section');panel.id='lutBrowser';panel.hidden=true;panel.setAttribute('aria-label','LUT browser');
  panel.innerHTML=`<div class="lut-browser-header"><div><h2>LUT BROWSER</h2><p id="lutCount" class="help"></p></div><button id="closeLutBrowser" aria-label="Close LUT browser">✕</button></div><div class="lut-browser-search"><input id="browserLutSearch" type="search" aria-label="Search LUT library" placeholder="Search looks or folders…"><div class="flex gap-2 mt-2"><button id="browserImportLut">＋ Import LUTs</button><button id="collapseLuts">Collapse folders</button></div></div><div id="lutFolderTree" aria-label="LUT folders"></div><div class="lut-browser-footer"><p id="browserActiveLut" class="text-sm mb-3"></p><label class="slider">Intensity <output id="browserLutValue">100%</output><input id="browserLutIntensity" aria-label="LUT intensity" type="range" min="0" max="100" value="100"></label><div class="flex gap-2"><button id="browserCompare" class="flex-1">◐ Compare</button><button id="browserOriginal" class="flex-1">No LUT</button></div><p class="help mt-2">Click a look to apply it. Drag the image divider to compare.</p></div>`;
  right.append(panel);
  const opened=new Set(),buttons=new Map(),collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  function open(){panel.hidden=false;workspace.classList.add('lut-browser-open');$('browseLuts').setAttribute('aria-expanded','true');sync();$('browserLutSearch').focus();}
  function close(){panel.hidden=true;workspace.classList.remove('lut-browser-open');$('browseLuts').setAttribute('aria-expanded','false');$('browseLuts').focus();}
  function render(){
    const query=$('browserLutSearch').value,tree=folderTree(entries,query);buttons.clear();$('lutFolderTree').replaceChildren();
    $('lutCount').textContent=query?`${tree.count} matches · ${entries.size} looks`:`${entries.size} looks · folders from your library`;
    function add(node,parent,prefix='') {
      for(const [name,child] of [...node.folders].sort(([a],[b])=>collator.compare(a,b))) {
        const key=prefix+'/'+name,details=document.createElement('details'),summary=document.createElement('summary');details.className='lut-folder';details.dataset.folder=key;details.open=!!query||opened.has(key);
        const label=document.createElement('span');label.textContent=name;const count=document.createElement('span');count.className='lut-folder-count';count.textContent=child.count;summary.append(label,count);details.append(summary);
        details.addEventListener('toggle',()=>{if(!$('browserLutSearch').value){if(details.open)opened.add(key);else opened.delete(key);}});
        const children=document.createElement('div');children.className='lut-folder-children';add(child,children,key);details.append(children);parent.append(details);
      }
      for(const {id,item} of node.files.sort((a,b)=>collator.compare(a.item.name,b.item.name))) {
        const button=document.createElement('button');button.className='lut-entry';button.textContent=item.name;button.title=item.path||item.name;button.dataset.lutId=id;button.onclick=()=>change(s=>s.lut=id);buttons.set(id,button);parent.append(button);
      }
    }
    add(tree,$('lutFolderTree'));
    if(!tree.count){const p=document.createElement('p');p.className='help p-4';p.textContent=entries.size?'No LUTs match your search.':'No bundled LUTs yet. Add .cube files under html-version/luts and rebuild, or import files.';$('lutFolderTree').append(p);}
    sync();
  }
  function sync(){
    const f=current(),id=f?.settings.lut,item=entries.get(id),disabled=!f||isBusy(),intensity=f?.settings.lutIntensity??100;
    $('activeLut').textContent=item?.name||'Original · no LUT';$('activeLut').title=item?.path||'';
    $('browserActiveLut').textContent=f?(item?.path||'Original · no LUT'):'Open an image to preview looks';
    $('browserLutIntensity').value=intensity;$('browserLutValue').value=`${intensity}%`;
    for(const [key,button] of buttons){button.classList.toggle('selected',key===id);button.setAttribute('aria-pressed',String(key===id));button.disabled=disabled;}
    for(const key of ['browserLutIntensity','browserCompare','browserOriginal','clearLut'])$(key).disabled=disabled;
    $('browserCompare').classList.toggle('selected',compare());$('browserCompare').setAttribute('aria-pressed',String(compare()));
    $('browserOriginal').classList.toggle('selected',!id);
  }
  $('browseLuts').onclick=open;$('closeLutBrowser').onclick=close;
  $('browserLutSearch').oninput=render;
  $('collapseLuts').onclick=()=>{opened.clear();$('browserLutSearch').value='';render();};
  $('browserImportLut').onclick=()=>$('lutFiles').click();
  $('browserCompare').onclick=()=>$('compare').click();
  $('browserOriginal').onclick=$('clearLut').onclick=()=>change(s=>s.lut=null);
  $('browserLutIntensity').oninput=e=>{const input=$('lutIntensity');input.value=e.target.value;input.dispatchEvent(new Event('input'));$('browserLutValue').value=e.target.value+'%';};
  $('browserLutIntensity').onchange=()=>$('lutIntensity').dispatchEvent(new Event('change'));
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopImmediatePropagation();close();}},true);
  render();
  return {open,close,sync,refresh:render};
}

