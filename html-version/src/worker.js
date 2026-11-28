import { processPixels } from './engine.js';
import { healPixels } from './healing.js';
self.onmessage=({data:m})=>{try{const pixels=m.task==='heal'?healPixels(m.pixels,m.width,m.height,m.settings.spots):processPixels(m.pixels,m.width,m.height,m.settings,m.lut);self.postMessage({id:m.id,pixels},[pixels.buffer]);}catch(e){self.postMessage({id:m.id,error:e.message});}};
