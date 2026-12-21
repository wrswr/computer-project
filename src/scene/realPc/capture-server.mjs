import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const evidenceDirectory = path.resolve(here, '../../../docs/evidence/2026-12-15/real-pc-model');
const allowedOrigin = 'http://127.0.0.1:5187';
const allowedNames = new Set(['real-pc-assembled', 'real-pc-open', 'real-pc-cables', 'real-pc-gpu', 'real-pc-slot-empty', 'real-pc-cpu']);
const maximumBytes = 8 * 1024 * 1024;

const server = createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && origin !== allowedOrigin) {
    response.writeHead(403).end('forbidden origin');
    return;
  }
  response.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  response.setHeader('Vary', 'Origin');
  if (request.method === 'OPTIONS') {
    response.writeHead(204).end();
    return;
  }
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:5190');
  const name = url.searchParams.get('name') ?? '';
  if (request.method !== 'POST' || url.pathname !== '/capture' || !allowedNames.has(name)) {
    response.writeHead(404).end('not found');
    return;
  }
  if (!String(request.headers['content-type'] ?? '').startsWith('image/png')) {
    response.writeHead(415).end('PNG only');
    return;
  }
  const chunks = [];
  let received = 0;
  for await (const chunk of request) {
    received += chunk.length;
    if (received > maximumBytes) {
      response.writeHead(413).end('capture exceeds 8 MB');
      return;
    }
    chunks.push(chunk);
  }
  const output = path.join(evidenceDirectory, `${name}.png`);
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(output, Buffer.concat(chunks));
  response.writeHead(201, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ path: output, bytes: received }));
  process.stdout.write(`saved ${name}: ${received} bytes\n`);
});

server.listen(5190, '127.0.0.1', () => process.stdout.write('RealPc capture receiver on http://127.0.0.1:5190\n'));
