import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createVite } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const out = path.join(root, 'docs/evidence/atx-detail-v2');
const keys = new Set(['rear-before', 'rear-after', 'front-before', 'front-after', 'slots-after', 'gpu-after']);
const results = {};
await mkdir(out, { recursive: true });
const vite = await createVite({ root, configFile: false, server: { middlewareMode: true, hmr: false }, logLevel: 'error' });
const server = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/atx-game-metrics') {
    void (async () => {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16000) throw new Error('Metrics too large');
      }
      const metrics = JSON.parse(body);
      if (metrics.component !== 'RealPcModel') throw new Error('Invalid metrics');
      await writeFile(path.join(out, 'game-r3f-performance.json'), JSON.stringify(metrics, null, 2) + '\n');
      console.log('Saved R3F metrics', metrics);
      res.writeHead(200).end('ok');
    })().catch(error => { console.error(error); res.writeHead(400).end('invalid'); });
    return;
  }
  if (req.method !== 'POST' || req.url !== '/atx-capture') return vite.middlewares(req, res);
  void (async () => {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 12000000) throw new Error('Capture too large');
    }
    const { key, png, metrics } = JSON.parse(body);
    if (!keys.has(key) || !png?.startsWith('data:image/png;base64,')) throw new Error('Invalid capture');
    await writeFile(path.join(out, key + '.png'), Buffer.from(png.split(',')[1], 'base64'));
    results[key] = metrics;
    await writeFile(path.join(out, 'performance.json'), JSON.stringify(results, null, 2) + '\n');
    console.log('Saved', key, metrics);
    res.writeHead(200).end('ok');
  })().catch(error => { console.error(error); res.writeHead(400).end('invalid'); });
});
server.listen(5198, '127.0.0.1', () => console.log('Preview http://127.0.0.1:5198/src/scene/realPc/detail-v2.html?view=rear&version=before'));
process.on('SIGINT', () => { server.close(); void vite.close().then(() => process.exit()); });
