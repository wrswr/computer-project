import { createServer } from 'node:http';

const server = createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== '/alerts') {
    response.writeHead(404).end();
    return;
  }

  let body = '';
  request.setEncoding('utf8');
  request.on('data', (chunk) => {
    body += chunk;
    if (body.length > 512_000) {
      response.writeHead(413).end();
      request.destroy();
    }
  });
  request.on('end', () => {
    try {
      const payload = JSON.parse(body);
      if (!Array.isArray(payload.alerts) || payload.alerts.length === 0) {
        response.writeHead(400).end();
        return;
      }
      process.stdout.write(`PCWORLD_ALERT_RECEIVED ${JSON.stringify(payload)}\n`);
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    } catch {
      response.writeHead(400).end();
    }
  });
});

server.listen(3901, '0.0.0.0');
