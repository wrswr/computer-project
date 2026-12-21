import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createVite } from 'vite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const out = path.join(root, 'docs/evidence/atx-parts-blender-v4.1/integration');
await mkdir(out, { recursive: true });
const vite = await createVite({ root, configFile: false, cacheDir: path.join(root, 'node_modules/.vite-realpc-check'),
  optimizeDeps: { entries: ['src/scene/realPc/board-check.html'], include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom/client', '@react-three/fiber'], exclude: ['three', 'three/examples/jsm/loaders/GLTFLoader.js'], noDiscovery: true },
  server: { middlewareMode: true, hmr: false }, logLevel: 'error' });
const names = new Set(['blender-open', 'v2-open', 'blender-assembled', 'v2-assembled', 'blender-board', 'blender-rear']);
const server = createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/board-check-capture') return vite.middlewares(req, res);
  void (async () => {
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > 16000000) throw Error('too large'); }
    const { name, metrics, png } = JSON.parse(body);
    if (!names.has(name) || !png.startsWith('data:image/png;base64,')) throw Error('invalid capture');
    await writeFile(path.join(out, name+'.png'), Buffer.from(png.split(',')[1], 'base64'));
    await writeFile(path.join(out, name+'.json'), JSON.stringify(metrics, null, 2)+'\n');
    console.log('Saved', name, metrics); res.writeHead(200).end('ok');
  })().catch(e => { console.error(e); res.writeHead(400).end('invalid'); });
});
server.listen(5201, '127.0.0.1', () => console.log('ATX integration preview on 127.0.0.1:5201'));
process.on('SIGINT', () => { server.close(); void vite.close().then(() => process.exit()); });
