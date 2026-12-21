import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const caddy = await readFile(new URL('../deploy/Caddyfile', import.meta.url), 'utf8');
const productionCompose = await readFile(new URL('../compose.production.yaml', import.meta.url), 'utf8');
const productionDeploy = await readFile(new URL('./deploy-production.ps1', import.meta.url), 'utf8');
const productionBackup = await readFile(new URL('./backup-production.ps1', import.meta.url), 'utf8');
const apiSource = await readFile(new URL('../apps/api/server.mjs', import.meta.url), 'utf8');
const alertmanagerConfig = await readFile(new URL('../deploy/monitoring/alertmanager.yml', import.meta.url), 'utf8');
const prometheusConfig = await readFile(new URL('../deploy/monitoring/prometheus.yml', import.meta.url), 'utf8');

const requiredHeaders = [
  'X-Content-Type-Options "nosniff"',
  'X-Frame-Options "DENY"',
  'Referrer-Policy "strict-origin-when-cross-origin"',
  'Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"',
  'Cross-Origin-Opener-Policy "same-origin"',
  'Cross-Origin-Resource-Policy "same-origin"',
];
for (const header of requiredHeaders) assert.ok(caddy.includes(header), `Missing production header: ${header}`);
assert.ok(caddy.includes('@publicDomain') && caddy.includes('not host localhost 127.0.0.1 ::1'), 'HSTS must not be enabled on local preview hosts');
assert.ok(caddy.includes('header @publicDomain Strict-Transport-Security "max-age=31536000"'), 'Public HTTPS sites must enable HSTS');

const cspLine = caddy.match(/Content-Security-Policy\s+"([^"]+)"/)?.[1];
assert.ok(cspLine, 'Production CSP must be configured');
for (const directive of [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "connect-src 'self' wss://{$PUBLIC_HOSTNAME}",
]) assert.ok(cspLine.includes(directive), `CSP missing ${directive}`);
assert.ok(!cspLine.includes("'unsafe-eval'"), 'Production scripts must not allow eval');
assert.ok(cspLine.includes("style-src 'self' 'unsafe-inline'"), 'R3F component inline styles must remain available');
assert.ok(cspLine.includes('img-src \'self\' data: blob:'), 'Generated scene imagery and local previews must remain available');
assert.ok(cspLine.includes('worker-src \'self\' blob:'), 'Same-origin and blob workers must remain available');

assert.ok(productionCompose.includes('PUBLIC_HOSTNAME: ${PUBLIC_HOSTNAME:?'), 'Production hostname must be explicit');
assert.ok(productionCompose.includes('WEB_ORIGIN: "${WEB_ORIGIN:-https://${PUBLIC_HOSTNAME:?'), 'Production API origin must default to HTTPS hostname');
assert.ok(productionCompose.includes('prom/alertmanager:v0.35.1'), 'Production Alertmanager image must use the reviewed pinned version');
assert.ok(productionCompose.includes('127.0.0.1:${ALERTMANAGER_PORT:-9093}:9093'), 'Alertmanager UI must only bind to host loopback');
assert.ok(productionCompose.includes('file: ${ALERT_WEBHOOK_URL_FILE:?'), 'Webhook URL must be provided through a mounted file secret');
assert.ok(productionCompose.includes('notifications_egress'), 'Only the alert delivery service should receive a dedicated egress network');
assert.ok(alertmanagerConfig.includes('url_file: /run/secrets/pcworld_alert_webhook_url'), 'Alertmanager must read the webhook endpoint through a mounted secret file');
assert.ok(alertmanagerConfig.includes('send_resolved: true'), 'Alertmanager must send resolved notifications as well as firing alerts');
assert.ok(alertmanagerConfig.includes('follow_redirects: false'), 'Webhook requests must not follow redirects');
assert.ok(prometheusConfig.includes('targets: ["alertmanager:9093"]'), 'Prometheus must route alerts to and scrape Alertmanager');
assert.ok(apiSource.includes("credentials: true"), 'Credentialed API CORS must be explicit');
assert.ok(apiSource.includes("SameSite=Lax"), 'Session cookies must use SameSite=Lax');
assert.ok(apiSource.includes("HttpOnly"), 'Session cookies must be HttpOnly');
assert.ok(apiSource.includes("process.env.NODE_ENV === 'production' ? '; Secure'"), 'Production session cookies must be Secure');
assert.ok(apiSource.includes('allowedHeaders: [\'content-type\', \'authorization\', \'if-match\']'), 'API CORS must keep the request-header allowlist narrow');
const validateOnlyIndex = productionDeploy.indexOf('if ($ValidateOnly)');
const databaseReadyIndex = productionDeploy.indexOf('up -d --wait db');
const preDeployBackupIndex = productionDeploy.indexOf('backup-production.ps1');
const appRolloutIndex = productionDeploy.indexOf('up -d --build');
assert.ok(validateOnlyIndex >= 0 && validateOnlyIndex < databaseReadyIndex && databaseReadyIndex < preDeployBackupIndex && preDeployBackupIndex < appRolloutIndex,
  'Production deploy must wait for PostgreSQL and finish the backup before starting app containers/migrations');
assert.ok(productionDeploy.includes("-notmatch '\\.dump\\.enc$'") && productionDeploy.includes('application rollout was stopped'),
  'Production deploy must stop if the encrypted pre-deploy rollback point is missing or invalid');
assert.ok(productionBackup.includes('Unprotect-PcworldBackup -InputPath $encryptedTemporaryPath') &&
  productionBackup.includes('$verifiedPlainHash -ne $expectedPlainHash') &&
  productionDeploy.includes('Readback: HMAC accepted; decrypted payload SHA-256 matches the pg_dump output.'),
  'Production deploy must require a cryptographically read-back-verified PostgreSQL archive before migrations');

console.log(JSON.stringify({
  status: 'passed',
  checks: [
    'production security headers include MIME, framing, referrer, HSTS, permissions and isolation protections',
    'production CSP is same-origin, rejects eval/objects/frames, and explicitly allows the app WebSocket endpoint',
    'CSP keeps the R3F inline-style, blob preview, image and worker capabilities used by the game',
    'production host/origin, credentialed CORS allowlist, and Secure HttpOnly SameSite session cookie are configured',
    'production deploy requires an encrypted database rollback point whose HMAC and decrypted payload SHA-256 are verified before migrations',
    'Alertmanager receives its HTTPS webhook URL from a mounted file secret, sends resolved events, and is only host-accessible through loopback',
  ],
}, null, 2));
