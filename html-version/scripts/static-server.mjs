import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
export function staticServer(directory) {
  const root=path.resolve(directory);
  return http.createServer(async(req,res)=>{
    try {
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const file=path.resolve(root,'.'+(pathname.endsWith('/')?pathname+'index.html':pathname));
      if(!file.startsWith(root+path.sep)||path.basename(file).startsWith('.')){res.writeHead(403);res.end();return;}
      const data=await readFile(file);
      res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream','X-Content-Type-Options':'nosniff'});
      res.end(data);
    }catch{res.writeHead(404);res.end('Not found. Run npm run build first.');}
  });
}
