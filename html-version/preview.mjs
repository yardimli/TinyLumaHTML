import { fileURLToPath } from 'node:url';
import { staticServer } from './scripts/static-server.mjs';
staticServer(fileURLToPath(new URL('./',import.meta.url))).listen(5173,'127.0.0.1',()=>console.log('TinyLuma: http://127.0.0.1:5173/dist/'));

