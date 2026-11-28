import { readdir, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Catalog names only: the browser reads original cubes from the sibling folder.
export async function buildLuts(root='luts', output='dist') {
  const catalog=[];
  async function walk(directory,relative='') {
    let entries;
    try { entries=await readdir(directory,{withFileTypes:true}); }
    catch(error) { if(error.code==='ENOENT'&&!relative)return; throw error; }
    entries.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
    for(const entry of entries) {
      const file=path.join(directory,entry.name),name=relative?relative+'/'+entry.name:entry.name;
      if(entry.isDirectory()) { await walk(file,name); continue; }
      if(!entry.isFile()||!entry.name.toLowerCase().endsWith('.cube'))continue;
      catalog.push({id:'bundled:'+name,name:entry.name.replace(/\.cube$/i,''),path:name,asset:'../luts/'+name.split('/').map(encodeURIComponent).join('/')});
    }
  }
  await walk(root);
  await mkdir(output,{recursive:true});
  await writeFile(path.join(output,'lut-build-report.json'),JSON.stringify({count:catalog.length,validation:'CUBE contents are parsed in the browser when selected.'},null,2));
  console.log('LUT library: '+catalog.length+' original .cube files cataloged; no LUT copies generated.');
  return catalog;
}
