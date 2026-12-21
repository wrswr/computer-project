import Fastify from 'fastify';
import pg from 'pg';
import { attachRealtime } from '../api/realtime.mjs';
import { createServiceMetrics, registerHttpMetrics } from '../api/prometheus-metrics.mjs';

const { Pool } = pg;
const app = Fastify({ logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] } });
const metrics = createServiceMetrics('realtime');
registerHttpMetrics(app, metrics);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  application_name: 'pc-world-realtime',
  max: Number(process.env.PG_POOL_MAX ?? 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {}),
});
let realtime;

app.get('/health', async (_request, reply) => {
  if (!realtime?.isAuthorityHealthy()) {
    return reply.code(503).send({ status: 'unavailable', service: 'pc-world-realtime', reason: 'realtime_authority_unavailable' });
  }
  try {
    await pool.query('SELECT 1');
    metrics.setDatabaseAvailable(true);
    return { status: 'ok', service: 'pc-world-realtime' };
  } catch (error) {
    metrics.setDatabaseAvailable(false);
    throw error;
  }
});
app.get('/metrics', async (_request, reply) => reply
  .type('text/plain; version=0.0.4; charset=utf-8')
  .send(metrics.render()));

let shuttingDown = false;

async function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  await realtime?.close().catch((error) => app.log.error({ err: error }, 'realtime shutdown failed'));
  await app.close().catch((error) => app.log.error({ err: error }, 'realtime HTTP shutdown failed'));
  await pool.end().catch((error) => app.log.error({ err: error }, 'realtime database pool shutdown failed'));
  if (exitCode !== undefined) process.exit(exitCode);
}

const realtimeOptions = {
  webOrigin: (process.env.WEB_ORIGINS ?? process.env.WEB_ORIGIN ?? 'http://localhost:5173')
    .split(',').map((value) => value.trim()).filter(Boolean),
  onAuthorityLost: (error) => {
    app.log.fatal({ err: error }, 'stopping realtime process after losing database authority');
    void shutdown(1);
  },
};

const startupDeadline = Date.now() + Number(process.env.REALTIME_STARTUP_RETRY_MS ?? 60_000);
let startupAttempt = 0;
while (!realtime) {
  try {
    realtime = await attachRealtime(app, pool, realtimeOptions);
  } catch (error) {
    const details = `${error?.code ?? ''} ${error?.message ?? error}`;
    const transientDatabaseFailure = /ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|connection timeout|connection terminated/i.test(details);
    if (!transientDatabaseFailure || Date.now() >= startupDeadline) throw error;
    const delayMs = Math.min(5_000, 250 * (2 ** Math.min(startupAttempt, 4)));
    startupAttempt += 1;
    app.log.warn({ attempt: startupAttempt, retryInMs: delayMs, err: error }, 'database is not ready for realtime authority; retrying startup');
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}
const port = Number(process.env.PORT ?? 3100);
await app.listen({ host: '0.0.0.0', port });
app.log.info({ port }, 'PC WORLD realtime service listening');

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
