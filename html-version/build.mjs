import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { embedAssets } from './build-html.mjs';
import { buildLuts } from './scripts/build-luts.mjs';
await mkdir('dist', { recursive: true });
execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js','-i','src/style.css','-o','dist/style.css','--minify']);
const worker = await build({entryPoints:['src/worker.js'],bundle:true,write:false,format:'iife',minify:true});
const catalog=await buildLuts();
const app = await build({entryPoints:['src/app.js'],bundle:true,write:false,format:'iife',minify:true,define:{WORKER_SOURCE:JSON.stringify(worker.outputFiles[0].text),LUT_CATALOG:JSON.stringify(catalog)}});
let html = await readFile('src/index.html','utf8');
html = embedAssets(html, await readFile('dist/style.css','utf8'), app.outputFiles[0].text);
// Validate the actual embedded script, not just the pre-injection bundle.
const embedded = html.match(/<script>([\s\S]*?)<\/script>/i);
if (!embedded || html.includes('<!--SCRIPT-->')) throw new Error('Script embedding failed');
new Script(embedded[1], { filename: 'dist/index.html inline script' });
new Script(worker.outputFiles[0].text, { filename: 'embedded worker' });
await writeFile('dist/index.html',html);
console.log('Built dist/index.html — serve through Apache. Original LUTs load from ../luts/.');

