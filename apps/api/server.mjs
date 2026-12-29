
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import nodemailer from 'nodemailer';
import pg from 'pg';
import { z } from 'zod';
import { createHash, randomBytes, randomInt, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { verifyMatchReplay } from './realtime.mjs';
import { createReplayApiResponse } from './replay-envelope.mjs';
import { CLOUD_SAVE_MAX_BYTES, CLOUD_SAVE_BODY_LIMIT } from './cloud-save-limits.mjs';
import { createServiceMetrics, registerHttpMetrics } from './prometheus-metrics.mjs';
import { contentManifestSchema } from './content-manifest.mjs';
import { inspectGlbAsset } from './glb-qa.mjs';
import { ADMIN_PERMISSION, authorizeAdminRequest, permissionsForAdminRole } from './admin-auth.mjs';
import { validStudioDraft } from './content-studio-drafts.mjs';
import { rolloutBucket, selectContentRelease } from './content-rollout.mjs';
import { parseWorldDocument } from './adventure-content.mjs';
import { buildChallengeWorldDocumentSchema } from './builder-content.mjs';
import { buildChallenges, getBuildCategories, getBuildHardwarePart, isHardwareCatalogVersion, selectBuildParts, CURRENT_HARDWARE_CATALOG_VERSION } from '../../src/content/hardware.ts';
import { evaluateBuild } from '../../src/simulation/build-compatibility.ts';
import { createComputerState, LEGACY_SIMULATION_RULES_VERSION, SIMULATION_RULES_VERSION } from '../../src/simulation/engine.ts';
import { createComputerState as createLegacyComputerState } from '../../src/simulation/engine-v1.ts';
import { createAdventureChallenge, verifyAdventureActionLog } from './adventure-run-verifier.mjs';
import { adventureMissions } from '../../src/game/adventure-mission.ts';
import {
  createDailyPrecisionChallenge,
  createPrecisionChallenge,
  dailyPrecisionParameters,
  parsePrecisionScenarioDocument,
  precisionScenarios,
  PRECISION_RULES_VERSION,
  BUILTIN_PRECISION_CONTENT_VERSION,
  verifyPrecisionRun,
} from '../../src/game/precision-challenge.ts';
import {
  createTowerDefenseState,
  normalizeDefenseRelease,
  normalizeTowerDefenseReplay,
  replayTowerDefense,
  towerDefenseStateFingerprint,
  TOWER_DEFENSE_RULES_VERSION,
  BUILTIN_DEFENSE_CONTENT_VERSION,
} from '../../src/simulation/tower-defense.ts';

const { Pool } = pg;
const scrypt = promisify(scryptCallback);
const app = Fastify({
  logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  bodyLimit: 700_000,
  trustProxy: process.env.TRUST_PROXY === 'true',
});
const metrics = createServiceMetrics('api');
registerHttpMetrics(app, metrics);
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX ?? 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {}),
});

const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const REQUIRE_VERIFIED_EMAIL = process.env.NODE_ENV === 'production' || process.env.REQUIRE_VERIFIED_EMAIL === 'true';
const AUTH_EMAIL_MODE = process.env.AUTH_EMAIL_MODE ?? (process.env.NODE_ENV === 'production' ? 'resend' : 'console');
const AUTH_EMAIL_FROM = process.env.AUTH_EMAIL_FROM ?? '';
const SMTP_HOST = process.env.SMTP_HOST ?? '';
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 0);
const SMTP_SECURE = process.env.SMTP_SECURE === 'true';
const SMTP_USER = process.env.SMTP_USER ?? '';
const SMTP_PASS = process.env.SMTP_PASS ?? '';
let authEmailTransporter;
const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(10).max(128),
  nickname: z.string().trim().min(2).max(32),
}).strict();
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).strict();
const cloudSaveSchema = z.object({
  schemaVersion: z.number().int().min(1).max(100),
  contentVersion: z.string().trim().min(1).max(100),
  simulationVersion: z.string().trim().min(1).max(100),
  revision: z.number().int().min(0).max(2_000_000_000),
  payload: z.record(z.string(), z.unknown()),
}).strict();
const profileSchema = z.object({
  nickname: z.string().trim().min(2).max(32).optional(),
  leaderboardPublic: z.boolean().optional(),
}).strict().refine((value) => value.nickname !== undefined || value.leaderboardPublic !== undefined);
const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) }).strict();
const emailRequestSchema = z.object({ email: emailSchema }).strict();
const oneTimeTokenSchema = z.object({ token: z.string().min(32).max(128) }).strict();
const passwordResetSchema = z.object({ token: z.string().min(32).max(128), password: z.string().min(10).max(128) }).strict();
const publishContentSchema = z.object({
  manifest: z.unknown(),
  worldDocuments: z.array(z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
    contentBase64: z.string().min(4).max(700_000),
  }).strict()).min(1).max(500),
  assets: z.array(z.object({
    id: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
    contentBase64: z.string().min(4).max(22_369_624),
  }).strict()).max(5000).default([]),
}).strict();
const rollbackContentSchema = z.object({ contentVersion: z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/) }).strict();
const reviewContentSchema = z.object({
  contentVersion: z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(1000).optional().default(''),
}).strict();
const rolloutContentSchema = z.object({
  contentVersion: z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  rolloutPercent: z.number().int().min(0).max(100),
}).strict();
const leaderboardQuerySchema = z.object({
  mode: z.enum(['precision', 'build', 'tower-defense', 'multiplayer', 'adventure']).default('precision'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  season: z.string().trim().min(1).max(80).optional(),
  challengeId: z.string().regex(/^BUILD-[A-Z0-9]+-[0-9]{3}$/).optional(),
}).strict();
const personalLeaderboardQuerySchema = z.object({
  mode: z.enum(['precision', 'build', 'tower-defense', 'multiplayer', 'adventure']).default('precision'),
  challengeId: z.string().regex(/^BUILD-[A-Z0-9]+-[0-9]{3}$/).optional(),
}).strict().refine((query) => !query.challengeId || query.mode === 'build', 'challengeId requires build mode');
const createSeasonSchema = z.object({
  slug: z.string().trim().min(3).max(48).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
}).strict().refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
  message: 'endsAt must be after startsAt',
  path: ['endsAt'],
});
const seasonTransitionSchema = z.object({ status: z.enum(['active', 'closed']) }).strict();
const operationsListSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }).strict();
const createAdminCredentialSchema = z.object({
  label: z.string().trim().min(2).max(64),
  role: z.enum(['content_reviewer', 'content_publisher', 'release_manager', 'operations_viewer', 'operations_manager']),
  expiresInDays: z.number().int().min(1).max(90).default(30),
}).strict();
const accountAuditQuerySchema = z.object({ q: z.string().trim().min(2).max(254) }).strict();
const accountTransitionSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().min(8).max(1000),
}).strict();
const buildSubmissionSchema = z.object({
  challengeId: z.string().regex(/^BUILD-[A-Z0-9]+-[0-9]{3}$/),
  contentVersion: z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  selection: z.object({
    cpu: z.string().min(2).max(64),
    motherboard: z.string().min(2).max(64),
    memory: z.string().min(2).max(64),
    gpu: z.string().min(2).max(64),
    storage: z.string().min(2).max(64),
    cooler: z.string().min(2).max(64),
    psu: z.string().min(2).max(64),
    case: z.string().min(2).max(64),
    operatingSystem: z.string().min(2).max(64),
    caseCooling: z.string().min(2).max(64).optional(),
    powerCabling: z.string().min(2).max(64).optional(),
    ssdCooling: z.string().min(2).max(64).optional(),
    monitor: z.string().min(2).max(64).optional(),
    videoCable: z.string().min(2).max(64).optional(),
    captureCard: z.string().min(2).max(64).optional(),
    secondaryStorage: z.string().min(2).max(64).optional(),
    primarySataPort: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).optional(),
    networkAdapter: z.string().min(2).max(64).optional(),
    networkAntenna: z.string().min(2).max(64).optional(),
    laptopPlatform: z.string().min(2).max(64).optional(),
    laptopMemory: z.string().min(2).max(64).optional(),
    battery: z.string().min(2).max(64).optional(),
    adapter: z.string().min(2).max(64).optional(),
  }).strict(),
}).strict();

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function contentAssetType(assetPath) {
  const extension = assetPath.toLowerCase().split('.').at(-1);
  return ({
    glb: 'model/gltf-binary',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    avif: 'image/avif',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    json: 'application/json; charset=utf-8',
  })[extension] ?? 'application/octet-stream';
}

function normalizeJson(value) {
  return Array.isArray(value) ? value.map(normalizeJson) :
    value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalizeJson(value[key])])) : value;
}

function stableJson(value) {
  return JSON.stringify(normalizeJson(value));
}

function sameJson(left, right) {
  return stableJson(left) === stableJson(right);
}

function sameSimulationFingerprint(left, right) {
  try {
    return sameJson(JSON.parse(left), JSON.parse(right));
  } catch {
    return false;
  }
}

function maskEmail(email) {
  const separator = email.indexOf('@');
  if (separator < 1) return '***';
  return email.slice(0, 1) + '***' + email.slice(separator);
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${Buffer.from(derived).toString('hex')}`;
}

async function verifyPassword(password, encoded) {
  const [algorithm, saltHex, expectedHex] = encoded.split('$');
  if (algorithm !== 'scrypt' || !/^[0-9a-f]{32}$/i.test(saltHex ?? '') || !/^[0-9a-f]{128}$/i.test(expectedHex ?? '')) return false;
  const derived = Buffer.from(await scrypt(password, Buffer.from(saltHex, 'hex'), 64));
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

async function issueSession(client, userId) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await client.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [tokenHash, userId, expiresAt],
  );
  return { token, tokenHash, expiresAt };
}

async function adminAuthorizationError(request, requiredPermission) {
  let authorization = authorizeAdminRequest(request.headers.authorization, process.env);
  if (!authorization.ok && authorization.error !== 'content_admin_configuration_invalid') {
    const presentedToken = typeof request.headers.authorization === 'string' && request.headers.authorization.startsWith('Bearer ')
      ? request.headers.authorization.slice(7).trim()
      : '';
    if (presentedToken.length >= 32 && presentedToken.length <= 128) {
      const dynamic = await pool.query(
        'SELECT key_id, role FROM admin_credentials WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()',
        [sha256(presentedToken)],
      );
      if (dynamic.rowCount) {
        const permissions = permissionsForAdminRole(dynamic.rows[0].role);
        if (permissions) authorization = { ok: true, role: dynamic.rows[0].role, keyId: dynamic.rows[0].key_id, permissions };
      }
    }
  }
  if (!authorization.ok) return { status: authorization.status, error: authorization.error };
  if (!authorization.permissions.includes(requiredPermission)) return { status: 403, error: 'insufficient_admin_scope' };
  request.adminPrincipal = { role: authorization.role, keyId: authorization.keyId };
  request.adminPermissions = authorization.permissions;
  return null;
}
function requireAdminPermission(requiredPermission) {
  return async (request, reply) => {
    const authError = await adminAuthorizationError(request, requiredPermission);
    if (authError) return reply.code(authError.status).send({ error: authError.error });
  };
}
function sendValidationError(reply, result) {
  return reply.code(400).send({ error: 'invalid_request', issues: result.error.issues.map(({ path: issuePath, message }) => ({ path: issuePath.join('.'), message })) });
}

function setSessionCookie(reply, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  reply.header('set-cookie', `pcw_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`);
}

function clearSessionCookie(reply) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  reply.header('set-cookie', `pcw_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function sessionTokenFromRequest(request) {
  const authorization = request.headers.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) return authorization.slice(7).trim();
  const cookieHeader = request.headers.cookie;
  if (typeof cookieHeader !== 'string') return '';
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith('pcw_session='));
  return cookie ? decodeURIComponent(cookie.slice('pcw_session='.length)) : '';
}
async function runMigrations() {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(721903114)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    const migrationDir = new URL('./migrations/', import.meta.url);
    const names = (await readdir(fileURLToPath(migrationDir))).filter((name) => name.endsWith('.sql')).sort();
    for (const name of names) {
      const alreadyApplied = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [name]);
      if (alreadyApplied.rowCount) continue;
      const sql = await readFile(new URL(name, migrationDir), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [name]);
        await client.query('COMMIT');
        app.log.info({ migration: name }, 'database migration applied');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(721903114)').catch(() => undefined);
    client.release();
  }
}

app.decorateRequest('authUser', null);
app.decorateRequest('sessionHash', null);

async function requireSession(request, reply) {
  const token = sessionTokenFromRequest(request);
  if (token.length < 32 || token.length > 128) return reply.code(401).send({ error: 'unauthorized' });
  const tokenHash = sha256(token);
  const result = await pool.query(
    `SELECT u.id, u.email, u.status
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'
       AND ($2::boolean = false OR u.email_verified_at IS NOT NULL)`,
    [tokenHash, REQUIRE_VERIFIED_EMAIL],
  );
  if (!result.rowCount) return reply.code(401).send({ error: 'unauthorized' });
  request.authUser = result.rows[0];
  request.sessionHash = tokenHash;
}

async function requireCloudAccountContext(request, reply) {
  const expectedAccountId = request.headers['x-pcw-account-context'];
  if (typeof expectedAccountId !== 'string' || expectedAccountId !== request.authUser.id) {
    return reply.code(409).send({ error: 'cloud_account_context_changed' });
  }
}

async function attachOptionalSession(request) {
  const token = sessionTokenFromRequest(request);
  if (token.length < 32 || token.length > 128) return null;
  const tokenHash = sha256(token);
  const result = await pool.query(
    `SELECT u.id, u.email, u.status
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'
       AND ($2::boolean = false OR u.email_verified_at IS NOT NULL)`,
    [tokenHash, REQUIRE_VERIFIED_EMAIL],
  );
  if (!result.rowCount) return null;
  request.authUser = result.rows[0];
  request.sessionHash = tokenHash;
  return request.authUser;
}

async function currentContentRelease(userId) {
  const [stableResult, grayResult] = await Promise.all([
    pool.query("SELECT content_version, manifest_hash, manifest_json, published_at FROM content_releases WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 1"),
    pool.query("SELECT content_version, manifest_hash, manifest_json, published_at, rollout_percent FROM content_releases WHERE status = 'gray' LIMIT 1"),
  ]);
  return selectContentRelease(stableResult.rows[0], grayResult.rows[0], userId);
}

function authEmailReady() {
  if (AUTH_EMAIL_MODE === 'console') return process.env.NODE_ENV !== 'production';
  if (AUTH_EMAIL_MODE === 'resend') return Boolean(process.env.RESEND_API_KEY && AUTH_EMAIL_FROM);
  return AUTH_EMAIL_MODE === 'smtp' && process.env.NODE_ENV !== 'production' && Boolean(
    SMTP_HOST && Number.isInteger(SMTP_PORT) && SMTP_PORT >= 1 && SMTP_PORT <= 65_535 && AUTH_EMAIL_FROM &&
    (Boolean(SMTP_USER) === Boolean(SMTP_PASS)),
  );
}

function getAuthEmailTransporter() {
  if (process.env.NODE_ENV === 'production' || AUTH_EMAIL_MODE !== 'smtp' || !authEmailReady()) {
    throw new Error('auth_email_not_configured');
  }
  authEmailTransporter ??= nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    ...(SMTP_USER ? { auth: { user: SMTP_USER, pass: SMTP_PASS } } : {}),
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 8_000,
    requireTLS: process.env.SMTP_REQUIRE_TLS === 'true',
  });
  return authEmailTransporter;
}

async function createAuthActionToken(userId, purpose) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const account = await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!account.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query('DELETE FROM account_action_tokens WHERE user_id = $1 AND expires_at <= now()', [userId]);
    const recent = await client.query(
      "SELECT 1 FROM account_action_tokens WHERE user_id = $1 AND purpose = $2 AND created_at > now() - interval '60 seconds'",
      [userId, purpose],
    );
    if (recent.rowCount) {
      await client.query('COMMIT');
      return null;
    }
    await client.query('DELETE FROM account_action_tokens WHERE user_id = $1 AND purpose = $2', [userId, purpose]);
    const token = randomBytes(32).toString('base64url');
    await client.query(
      "INSERT INTO account_action_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1, $2, $3, now() + interval '30 minutes')",
      [sha256(token), userId, purpose],
    );
    await client.query('COMMIT');
    return token;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function sendAuthActionEmail(to, purpose, token) {
  const actionParameter = purpose === 'email_verification' ? 'email_verify' : 'password_reset';
  const actionUrl = new URL('/', process.env.PUBLIC_WEB_URL ?? process.env.WEB_ORIGIN ?? 'http://localhost:5173');
  if (!['http:', 'https:'].includes(actionUrl.protocol)) throw new Error('auth_email_url_invalid');
  actionUrl.searchParams.set(actionParameter, token);
  if (AUTH_EMAIL_MODE === 'console' && process.env.NODE_ENV !== 'production') {
    app.log.info({ purpose, actionUrl: actionUrl.toString() }, 'development auth email link');
    return;
  }
  if (!authEmailReady()) throw new Error('auth_email_not_configured');
  const isVerification = purpose === 'email_verification';
  const title = isVerification ? '验证你的 PC WORLD 邮箱' : '重置 PC WORLD 密码';
  const instruction = isVerification
    ? '请确认你可以访问这个邮箱，然后返回 PC WORLD 登录。'
    : '我们收到了密码重置请求。完成重置后，所有已登录设备都会退出。';
  const html = '<main style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#18343b">' +
    '<h1>' + title + '</h1><p>' + instruction + '</p>' +
    '<p><a href="' + escapeHtml(actionUrl.toString()) + '" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#1c806d;color:white;text-decoration:none">' +
    (isVerification ? '验证邮箱' : '设置新密码') + '</a></p><p>链接 30 分钟内有效，且只能使用一次。</p></main>';
  if (AUTH_EMAIL_MODE === 'smtp') {
    if (!authEmailReady()) throw new Error('auth_email_not_configured');
    try {
      await getAuthEmailTransporter().sendMail({
        from: AUTH_EMAIL_FROM,
        to,
        subject: title,
        text: title + '\n' + instruction + '\n' + actionUrl.toString() + '\n链接 30 分钟内有效，且只能使用一次。',
        html,
      });
      return;
    } catch (error) {
      app.log.error({ code: error instanceof Error ? error.code ?? error.name : 'unknown' }, 'SMTP auth email delivery failed');
      throw new Error('auth_email_delivery_failed');
    }
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: AUTH_EMAIL_FROM, to: [to], subject: title, html, text: title + '\n' + instruction + '\n' + actionUrl.toString() }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('auth_email_delivery_failed');
  }
}

await app.register(cors, {
  origin: (process.env.WEB_ORIGINS ?? process.env.WEB_ORIGIN ?? 'http://localhost:5173')
    .split(',').map((value) => value.trim()).filter(Boolean),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['content-type', 'authorization', 'if-match'],
  maxAge: 600,
  credentials: true,
});
await app.register(rateLimit, { global: true, max: 120, timeWindow: '1 minute' });

app.get('/health', async () => ({ status: 'ok' }));
app.get('/api/health', async () => {
  try {
    await pool.query('SELECT 1');
    metrics.setDatabaseAvailable(true);
    return { status: 'ok', service: 'pc-world-api' };
  } catch (error) {
    metrics.setDatabaseAvailable(false);
    throw error;
  }
});
app.get('/metrics', async (_request, reply) => reply
  .type('text/plain; version=0.0.4; charset=utf-8')
  .send(metrics.render()));

app.post('/api/auth/register', {
  config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const input = registerSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  if (REQUIRE_VERIFIED_EMAIL && !authEmailReady()) return reply.code(503).send({ error: 'auth_email_not_configured' });
  const passwordHash = await hashPassword(input.data.password);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      'INSERT INTO users (email, password_hash, email_verified_at) VALUES ($1, $2, $3) RETURNING id, email, status, created_at',
      [input.data.email, passwordHash, REQUIRE_VERIFIED_EMAIL ? null : new Date()],
    );
    const user = inserted.rows[0];
    await client.query('INSERT INTO player_profiles (user_id, nickname) VALUES ($1, $2)', [user.id, input.data.nickname]);
    await client.query(
      `INSERT INTO player_progress (user_id, schema_version, content_version, progress_json)
       VALUES ($1, 26, 'local-bootstrap', $2::jsonb)`,
      [user.id, JSON.stringify({ schemaVersion: 26, lastCaseId: 'PC-014', completedCaseIds: [], completedLessonIds: [], completedChapterIds: [], bestScores: {}, completionCounts: {}, builderCompletedChallengeIds: [], builderResults: {}, completedWorldMissionIds: [], towerDefenseBestScore: 0, towerDefenseWins: 0, towerDefenseBestReplay: null, towerDefenseCheckpoint: null, bootEscapeBestScore: 0, bootEscapeCompletions: 0, bootEscapeRuns: [], bootEscapeCheckpoint: null, freeLabCheckpoint: null, precisionArenaCheckpoint: null, clinicCheckpoint: null, adventureCheckpoint: null, worldMissionReplays: {}, replayLibrary: { adventure: null, 'tower-defense': null, 'precision-arena': null, 'free-lab': null }, clinicCaseRecords: [] })],
    );
    const session = REQUIRE_VERIFIED_EMAIL ? null : await issueSession(client, user.id);
    await client.query('COMMIT');
    if (REQUIRE_VERIFIED_EMAIL) {
      try {
        const token = await createAuthActionToken(user.id, 'email_verification');
        if (!token) throw new Error('auth_action_token_cooldown');
        await sendAuthActionEmail(user.email, 'email_verification', token);
      } catch (error) {
        request.log.error({ code: error instanceof Error ? error.message : 'unknown' }, 'verification email could not be delivered');
        return reply.code(503).send({ error: 'auth_email_delivery_failed' });
      }
      return reply.code(202).send({ verificationRequired: true });
    }
    setSessionCookie(reply, session.token);
    return reply.code(201).send({ expiresAt: session.expiresAt, user: { id: user.id, email: user.email, nickname: input.data.nickname } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (error?.code === '23505') return reply.code(409).send({ error: 'email_already_registered' });
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/auth/login', {
  config: { rateLimit: { max: 8, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const input = loginSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const result = await pool.query(
    `SELECT u.id, u.email, u.password_hash, u.status, u.email_verified_at, p.nickname
     FROM users u JOIN player_profiles p ON p.user_id = u.id WHERE u.email = $1`,
    [input.data.email],
  );
  const user = result.rows[0];
  const passwordOkay = user ? await verifyPassword(input.data.password, user.password_hash) : false;
  if (!user || !passwordOkay || user.status !== 'active') return reply.code(401).send({ error: 'invalid_credentials' });
  if (REQUIRE_VERIFIED_EMAIL && !user.email_verified_at) return reply.code(403).send({ error: 'email_not_verified' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize session issuance with password reset and account changes.
    const locked = await client.query(
      `SELECT u.id, u.email, u.password_hash, u.status, u.email_verified_at, p.nickname
       FROM users u JOIN player_profiles p ON p.user_id = u.id WHERE u.id = $1 FOR UPDATE OF u`,
      [user.id],
    );
    const current = locked.rows[0];
    if (!current || current.password_hash !== user.password_hash || current.status !== 'active') {
      await client.query('ROLLBACK');
      return reply.code(401).send({ error: 'invalid_credentials' });
    }
    if (REQUIRE_VERIFIED_EMAIL && !current.email_verified_at) {
      await client.query('ROLLBACK');
      return reply.code(403).send({ error: 'email_not_verified' });
    }
    const session = await issueSession(client, current.id);
    await client.query('COMMIT');
    setSessionCookie(reply, session.token);
    return { expiresAt: session.expiresAt, user: { id: current.id, email: current.email, nickname: current.nickname } };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/auth/email/resend', {
  config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
}, async (request, reply) => {
  const input = emailRequestSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  if (!authEmailReady()) return reply.code(503).send({ error: 'auth_email_not_configured' });
  const result = await pool.query(
    "SELECT id, email FROM users WHERE email = $1 AND status = 'active' AND email_verified_at IS NULL",
    [input.data.email],
  );
  if (result.rowCount) {
    try {
      const token = await createAuthActionToken(result.rows[0].id, 'email_verification');
      if (token) await sendAuthActionEmail(result.rows[0].email, 'email_verification', token);
    } catch (error) {
      request.log.error({ code: error instanceof Error ? error.message : 'unknown' }, 'verification email could not be delivered');
    }
  }
  return reply.code(202).send({ accepted: true });
});

app.post('/api/auth/email/confirm', {
  config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
}, async (request, reply) => {
  const input = oneTimeTokenSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const action = await client.query(
      "SELECT user_id FROM account_action_tokens WHERE token_hash = $1 AND purpose = 'email_verification' AND expires_at > clock_timestamp()",
      [sha256(input.data.token)],
    );
    if (!action.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(400).send({ error: 'invalid_or_expired_token' });
    }
    const account = await client.query(
      "SELECT u.id AS user_id, u.email, p.nickname FROM users u JOIN player_profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.status = 'active' FOR UPDATE OF u",
      [action.rows[0].user_id],
    );
    const consumed = account.rowCount ? await client.query(
      "DELETE FROM account_action_tokens WHERE token_hash = $1 AND user_id = $2 AND purpose = 'email_verification' AND expires_at > clock_timestamp() RETURNING user_id",
      [sha256(input.data.token), action.rows[0].user_id],
    ) : null;
    if (!consumed?.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(400).send({ error: 'invalid_or_expired_token' });
    }
    const user = account.rows[0];
    await client.query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1', [user.user_id]);
    await client.query("DELETE FROM account_action_tokens WHERE user_id = $1 AND purpose = 'email_verification'", [user.user_id]);
    const session = await issueSession(client, user.user_id);
    await client.query('COMMIT');
    setSessionCookie(reply, session.token);
    return { expiresAt: session.expiresAt, user: { id: user.user_id, email: user.email, nickname: user.nickname } };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/auth/password/reset/request', {
  config: { rateLimit: { max: 5, timeWindow: '15 minutes' } },
}, async (request, reply) => {
  const input = emailRequestSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  if (!authEmailReady()) return reply.code(503).send({ error: 'auth_email_not_configured' });
  const result = await pool.query(
    "SELECT id, email FROM users WHERE email = $1 AND status = 'active' AND email_verified_at IS NOT NULL",
    [input.data.email],
  );
  if (result.rowCount) {
    try {
      const token = await createAuthActionToken(result.rows[0].id, 'password_reset');
      if (token) await sendAuthActionEmail(result.rows[0].email, 'password_reset', token);
    } catch (error) {
      request.log.error({ code: error instanceof Error ? error.message : 'unknown' }, 'password reset email could not be delivered');
    }
  }
  return reply.code(202).send({ accepted: true });
});

app.post('/api/auth/password/reset/complete', {
  config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
}, async (request, reply) => {
  const input = passwordResetSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const passwordHash = await hashPassword(input.data.password);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const action = await client.query(
      "SELECT user_id FROM account_action_tokens WHERE token_hash = $1 AND purpose = 'password_reset' AND expires_at > clock_timestamp()",
      [sha256(input.data.token)],
    );
    if (!action.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(400).send({ error: 'invalid_or_expired_token' });
    }
    const userId = action.rows[0].user_id;
    // Lock the account first, matching token issuance and login. Recheck and
    // consume the token after acquiring the lock, including its actual expiry.
    const account = await client.query(
      "SELECT id FROM users WHERE id = $1 AND status = 'active' AND email_verified_at IS NOT NULL FOR UPDATE",
      [userId],
    );
    const consumed = account.rowCount ? await client.query(
      "DELETE FROM account_action_tokens WHERE token_hash = $1 AND user_id = $2 AND purpose = 'password_reset' AND expires_at > clock_timestamp() RETURNING user_id",
      [sha256(input.data.token), userId],
    ) : null;
    if (!consumed?.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(400).send({ error: 'invalid_or_expired_token' });
    }
    await client.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [userId, passwordHash]);
    await client.query(
      "WITH revoked AS (DELETE FROM sessions WHERE user_id = $1 RETURNING token_hash) SELECT pg_notify('pcworld_session_revoked', 'session:' || token_hash) FROM revoked",
      [userId],
    );
    await client.query('DELETE FROM account_action_tokens WHERE user_id = $1', [userId]);
    await client.query('COMMIT');
    return reply.code(204).send();
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/auth/logout', { preHandler: requireSession }, async (request, reply) => {
  await pool.query(
    "WITH revoked AS (DELETE FROM sessions WHERE token_hash = $1 RETURNING token_hash) SELECT pg_notify('pcworld_session_revoked', 'session:' || token_hash) FROM revoked",
    [request.sessionHash],
  );
  clearSessionCookie(reply);
  return reply.code(204).send();
});

app.delete('/api/account', {
  preHandler: requireSession,
  config: { rateLimit: { max: 3, timeWindow: '15 minutes' } },
}, async (request, reply) => {
  const input = deleteAccountSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const account = await client.query(
      "SELECT password_hash FROM users WHERE id = $1 AND status = 'active' FOR UPDATE",
      [request.authUser.id],
    );
    if (!account.rowCount || !(await verifyPassword(input.data.password, account.rows[0].password_hash))) {
      await client.query('ROLLBACK');
      return reply.code(401).send({ error: 'invalid_credentials' });
    }
    const matches = await client.query(
      'SELECT id, status FROM matches WHERE id IN (SELECT match_id FROM match_players WHERE user_id = $1) FOR UPDATE',
      [request.authUser.id],
    );
    const matchIds = matches.rows.map((match) => match.id);
    const activeMatchIds = matches.rows.filter((match) => ['waiting', 'running'].includes(match.status)).map((match) => match.id);
    if (matchIds.length) {
      // Room snapshots contain identities; deterministic initial states and anonymized command logs do not.
      await client.query(
        'UPDATE matches SET room_code = NULL, room_state_json = NULL WHERE id = ANY($1::uuid[])',
        [matchIds],
      );
    }
    if (activeMatchIds.length) {
      await client.query(
        "UPDATE matches SET status = 'void', result_json = '{\"reason\":\"account-deleted\"}'::jsonb, winner_user_id = NULL, expires_at = NULL, finished_at = now() WHERE id = ANY($1::uuid[])",
        [activeMatchIds],
      );
      await client.query(
        'UPDATE match_players SET score = NULL, outcome = NULL WHERE match_id = ANY($1::uuid[])',
        [activeMatchIds],
      );
      await client.query('DELETE FROM match_commands WHERE match_id = ANY($1::uuid[])', [activeMatchIds]);
      await client.query('DELETE FROM audience_votes WHERE match_id = ANY($1::uuid[])', [activeMatchIds]);
    }
    await client.query("SELECT pg_notify('pcworld_session_revoked', $1)", ['user:' + request.authUser.id]);
    // Cascades remove profiles, cloud/local server progress, sessions, leaderboard entries,
    // and the deleted player's match rows. Command and vote logs retain their anonymous payloads.
    await client.query('DELETE FROM users WHERE id = $1', [request.authUser.id]);
    await client.query('COMMIT');
    clearSessionCookie(reply);
    return reply.code(204).send();
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.get('/api/me', { preHandler: requireSession }, async (request) => {
  const result = await pool.query(
    `SELECT u.id, u.email, u.created_at, p.nickname, p.settings_json, p.leaderboard_public
     FROM users u JOIN player_profiles p ON p.user_id = u.id WHERE u.id = $1`,
    [request.authUser.id],
  );
  return { user: result.rows[0] };
});

app.patch('/api/profile', { preHandler: requireSession }, async (request, reply) => {
  const input = profileSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const result = await pool.query(
    `UPDATE player_profiles SET
       nickname = COALESCE($2, nickname),
       leaderboard_public = COALESCE($3, leaderboard_public),
       updated_at = now()
     WHERE user_id = $1
     RETURNING user_id, nickname, leaderboard_public, settings_json, updated_at`,
    [request.authUser.id, input.data.nickname ?? null, input.data.leaderboardPublic ?? null],
  );
  return { profile: result.rows[0] };
});

app.get('/api/progress', { preHandler: requireSession }, async (request) => {
  const result = await pool.query(
    'SELECT schema_version, content_version, progress_json, revision, updated_at FROM player_progress WHERE user_id = $1',
    [request.authUser.id],
  );
  return { progress: result.rows[0] ?? null };
});

app.get('/api/cloud-save', { preHandler: [requireSession, requireCloudAccountContext] }, async (request, reply) => {
  const result = await pool.query(
    `SELECT schema_version, content_version, simulation_version, payload_json, revision, updated_at
     FROM cloud_saves WHERE user_id = $1`,
    [request.authUser.id],
  );
  if (!result.rowCount) return reply.code(404).send({ error: 'cloud_save_not_found', revision: 0 });
  return { save: result.rows[0] };
});

app.put('/api/cloud-save', {
  bodyLimit: CLOUD_SAVE_BODY_LIMIT,
  config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  preHandler: [requireSession, requireCloudAccountContext],
}, async (request, reply) => {
  const input = cloudSaveSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  if (Buffer.byteLength(JSON.stringify(input.data.payload), 'utf8') > CLOUD_SAVE_MAX_BYTES) {
    return reply.code(413).send({ error: 'cloud_save_too_large' });
  }
  const data = input.data;
  if (data.payload.schemaVersion !== undefined && data.payload.schemaVersion !== data.schemaVersion) {
    return reply.code(400).send({ error: 'cloud_save_schema_mismatch' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let result;
    if (data.revision === 0) {
      result = await client.query(
        `INSERT INTO cloud_saves (user_id, schema_version, content_version, simulation_version, payload_json, revision)
         VALUES ($1, $2, $3, $4, $5::jsonb, 1)
         ON CONFLICT (user_id) DO NOTHING
         RETURNING revision, updated_at`,
        [request.authUser.id, data.schemaVersion, data.contentVersion, data.simulationVersion, JSON.stringify(data.payload)],
      );
    } else {
      result = await client.query(
        `UPDATE cloud_saves SET schema_version = $3, content_version = $4, simulation_version = $5,
           payload_json = $6::jsonb, revision = revision + 1, updated_at = now()
         WHERE user_id = $1 AND revision = $2 AND schema_version <= $3
         RETURNING revision, updated_at`,
        [request.authUser.id, data.revision, data.schemaVersion, data.contentVersion, data.simulationVersion, JSON.stringify(data.payload)],
      );
    }
    if (!result.rowCount) {
      const current = await client.query('SELECT revision, schema_version, updated_at FROM cloud_saves WHERE user_id = $1', [request.authUser.id]);
      await client.query('ROLLBACK');
      const saved = current.rows[0];
      if (saved && saved.revision === data.revision && saved.schema_version > data.schemaVersion) {
        return reply.code(412).send({ error: 'cloud_save_newer_version', current: { revision: saved.revision, schemaVersion: saved.schema_version } });
      }
      return reply.code(409).send({ error: 'cloud_save_conflict', current: saved ?? { revision: 0 } });
    }
    await client.query('COMMIT');
    return { revision: result.rows[0].revision, updatedAt: result.rows[0].updated_at };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

const createAdventureRunSchema = z.object({
  worldId: z.enum([
    'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
    'network', 'firmware', 'operatingSystem', 'driver', 'display',
  ]),
}).strict();
const finishAdventureRunSchema = z.object({
  actions: z.array(z.unknown()).min(1).max(512),
}).strict();
const precisionRunResultSchema = z.object({
  actions: z.array(z.unknown()).min(1).max(5),
  prediction: z.string().trim().min(1).max(64),
  finalTick: z.number().int().nonnegative(),
}).strict();

async function currentRankedPrecisionCatalog() {
  const result = await pool.query(
    `SELECT r.content_version, r.manifest_json, d.world_id, d.content_sha256, d.document_json
     FROM (SELECT content_version, manifest_json FROM content_releases
           WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 1) r
     LEFT JOIN content_world_documents d ON d.content_version = r.content_version AND d.world_id = ANY($1::text[])`,
    [precisionScenarios.map(({ id }) => 'arena-' + id)],
  );
  const first = result.rows[0];
  const version = first?.content_version;
  const manifest = first?.manifest_json;
  if (!version || version === BUILTIN_PRECISION_CONTENT_VERSION || manifest?.contentVersion !== version ||
      manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;
  const entries = manifest.worlds.filter((entry) => entry.type === 'arena');
  if (entries.length !== precisionScenarios.length || result.rowCount !== precisionScenarios.length) return null;
  const scenarios = [];
  for (const { id } of precisionScenarios) {
    const worldId = 'arena-' + id;
    const entry = entries.find((item) => item.id === worldId);
    const row = result.rows.find((item) => item.world_id === worldId);
    if (!entry || !row || entry.sha256 !== row.content_sha256) return null;
    const scenario = parsePrecisionScenarioDocument(row.document_json, worldId, manifest.simulationVersion);
    if (!scenario) return null;
    scenarios.push(scenario);
  }
  return { version, scenarios };
}

async function archivedPrecisionScenario(contentVersion, scenarioId, simulationVersion) {
  if (!contentVersion || contentVersion === BUILTIN_PRECISION_CONTENT_VERSION) return null;
  const worldId = 'arena-' + scenarioId;
  const result = await pool.query(
    `SELECT r.manifest_json, d.content_sha256, d.document_json
     FROM content_releases r
     JOIN content_world_documents d ON d.content_version = r.content_version
     WHERE r.content_version = $1 AND r.status IN ('published', 'retired') AND d.world_id = $2`,
    [contentVersion, worldId],
  );
  const row = result.rows[0];
  const manifest = row?.manifest_json;
  if (!row || manifest?.contentVersion !== contentVersion || manifest.simulationVersion !== simulationVersion || !Array.isArray(manifest.worlds)) return null;
  const entry = manifest.worlds.find((candidate) => candidate.id === worldId && candidate.type === 'arena');
  if (!entry || typeof entry.sha256 !== 'string' || entry.sha256.toLowerCase() !== row.content_sha256) return null;
  return parsePrecisionScenarioDocument(row.document_json, worldId, simulationVersion);
}

const BUILTIN_ADVENTURE_CONTENT_VERSION = 'builtin-campaign-1';

function adventureContentWorldId(worldId) {
  return worldId === 'operatingSystem' ? 'operating-system' : worldId;
}

function createAdventureReplayBaseState(seed, simulationVersion) {
  if (simulationVersion === SIMULATION_RULES_VERSION) return createComputerState(seed, 'game-1080p');
  if (simulationVersion === LEGACY_SIMULATION_RULES_VERSION) return createLegacyComputerState(seed, 'game-1080p');
  return null;
}

async function archivedAdventureMission(contentVersion, worldId, simulationVersion) {
  if (!contentVersion || contentVersion === BUILTIN_ADVENTURE_CONTENT_VERSION) return null;
  const documentWorldId = adventureContentWorldId(worldId);
  const result = await pool.query(
    `SELECT r.manifest_json, d.content_sha256, d.document_json
     FROM content_releases r
     JOIN content_world_documents d ON d.content_version = r.content_version
     WHERE r.content_version = $1 AND r.status IN ('published', 'retired') AND d.world_id = $2`,
    [contentVersion, documentWorldId],
  );
  const row = result.rows[0];
  const manifest = row?.manifest_json;
  if (!row || manifest?.contentVersion !== contentVersion || manifest.simulationVersion !== simulationVersion || !Array.isArray(manifest.worlds)) return null;
  const entry = manifest.worlds.find((candidate) => candidate.id === documentWorldId && candidate.type === 'adventure');
  const baseMission = adventureMissions.find((candidate) => candidate.world === worldId);
  if (!entry || !baseMission || typeof entry.title !== 'string' || typeof entry.objective !== 'string' ||
      typeof entry.sha256 !== 'string' || entry.sha256.toLowerCase() !== row.content_sha256) return null;
  const parsed = parseWorldDocument('adventure', documentWorldId, row.document_json);
  if (!parsed.success) return null;
  const { schemaVersion: _schemaVersion, worldId: _worldId, ...rules } = parsed.data;
  const { patchWear: _patchWear, variable: _variable, scanRoute: _scanRoute, cpuCache: _cpuCache, virtualMemory: _virtualMemory, ...requiredBase } = baseMission;
  const mission = { ...requiredBase, name: entry.title.trim(), focus: entry.objective.trim(), ...rules };
  return mission.name && mission.focus ? mission : null;
}

async function currentRankedAdventureCatalog() {
  const worldIds = adventureMissions.map((mission) => adventureContentWorldId(mission.world));
  const result = await pool.query(
    `SELECT r.content_version, r.manifest_json, d.world_id, d.content_sha256, d.document_json
     FROM (SELECT content_version, manifest_json FROM content_releases
           WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 1) r
     LEFT JOIN content_world_documents d ON d.content_version = r.content_version AND d.world_id = ANY($1::text[])`,
    [worldIds],
  );
  const first = result.rows[0];
  const version = first?.content_version;
  const manifest = first?.manifest_json;
  if (!version || manifest?.contentVersion !== version ||
      manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;
  const entries = manifest.worlds.filter((entry) => entry.type === 'adventure');
  if (entries.length !== adventureMissions.length || result.rowCount !== adventureMissions.length) return null;
  const missions = [];
  for (const baseMission of adventureMissions) {
    const worldId = adventureContentWorldId(baseMission.world);
    const entry = entries.find((item) => item.id === worldId);
    const row = result.rows.find((item) => item.world_id === worldId);
    if (!entry || !row || typeof entry.title !== 'string' || typeof entry.objective !== 'string' ||
        entry.sha256 !== row.content_sha256 || !/^[a-f0-9]{64}$/.test(row.content_sha256)) return null;
    const parsed = parseWorldDocument('adventure', worldId, row.document_json);
    if (!parsed.success) return null;
    const { schemaVersion: _schemaVersion, worldId: _worldId, ...rules } = parsed.data;
    const mission = {
      ...baseMission,
      name: entry.title.trim(),
      focus: entry.objective.trim(),
      ...rules,
    };
    if (!mission.name || mission.name.length > 120 || !mission.focus || mission.focus.length > 500) return null;
    missions.push(mission);
  }
  return { version, missions };
}

async function restoreRankedPrecisionChallenge(match, meta) {
  if (!meta || match.rules_version !== PRECISION_RULES_VERSION || typeof meta.seasonSlug !== 'string' ||
      typeof meta.dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(meta.dateKey)) return null;
  const simulationVersion = match.initial_state_json?.rulesVersion;
  if (simulationVersion !== SIMULATION_RULES_VERSION && simulationVersion !== LEGACY_SIMULATION_RULES_VERSION) return null;
  if (meta.simulationRulesVersion !== undefined && meta.simulationRulesVersion !== simulationVersion) return null;
  const daily = dailyPrecisionParameters(meta.seasonSlug, meta.dateKey);
  if (daily.scenarioId !== meta.scenarioId || daily.targetPercent !== meta.targetPercent || daily.seed !== Number(match.seed)) return null;
  let snapshot;
  if (match.content_version === BUILTIN_PRECISION_CONTENT_VERSION) {
    if (meta.scenarioSnapshot !== undefined) return null;
  } else {
    snapshot = parsePrecisionScenarioDocument({
      schemaVersion: 1, worldId: 'arena-' + daily.scenarioId, scenario: meta.scenarioSnapshot,
    }, 'arena-' + daily.scenarioId, simulationVersion);
    const archived = await archivedPrecisionScenario(match.content_version, daily.scenarioId, simulationVersion);
    if (!snapshot || !archived || !sameJson(snapshot, archived)) return null;
  }
  try {
    const challenge = createPrecisionChallenge(daily.scenarioId, daily.targetPercent, daily.seed, snapshot, simulationVersion);
    return sameJson(match.initial_state_json, challenge.initialState) ? challenge : null;
  } catch {
    return null;
  }
}

app.post('/api/precision-runs', {
  preHandler: requireSession,
  config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
}, async (_request, reply) => {
  const activeSeason = await pool.query("SELECT id, slug FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  if (!activeSeason.rowCount) return reply.code(503).send({ error: 'no_active_season' });
  const season = activeSeason.rows[0];
  const dateKey = new Date().toISOString().slice(0, 10);
  const catalog = await currentRankedPrecisionCatalog();
  let challenge;
  try {
    challenge = createDailyPrecisionChallenge(season.slug, dateKey, catalog?.scenarios);
  } catch (error) {
    _request.log.warn({ err: error, contentVersion: catalog?.version }, 'daily precision scenario unavailable');
    return reply.code(503).send({ error: 'precision_daily_unavailable' });
  }
  const nextDay = new Date(`${dateKey}T00:00:00.000Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const expiresAt = nextDay.toISOString();
  const contentVersion = catalog?.version ?? BUILTIN_PRECISION_CONTENT_VERSION;
  const snapshotFields = challenge.scenarioSnapshot ? { scenarioSnapshot: challenge.scenarioSnapshot } : {};
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO matches
         (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at)
       VALUES ('precision', 'running', $1, $2, $3, $4::jsonb, $5::jsonb, now(), $6)
       RETURNING id, expires_at`,
      [
        PRECISION_RULES_VERSION,
        contentVersion,
        challenge.seed,
        JSON.stringify(challenge.initialState),
        JSON.stringify({ challenge: {
          seasonSlug: season.slug,
          dateKey,
          scenarioId: challenge.scenarioId,
          targetPercent: challenge.targetPercent,
          simulationRulesVersion: challenge.initialState.rulesVersion,
          ...snapshotFields,
        } }),
        expiresAt,
      ],
    );
    const run = inserted.rows[0];
    await client.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [run.id, _request.authUser.id]);
    await client.query('COMMIT');
    return {
      run: {
        id: run.id,
        scenarioId: challenge.scenarioId,
        targetPercent: challenge.targetPercent,
        seed: challenge.seed,
        rulesVersion: challenge.rulesVersion,
        contentVersion,
        ...snapshotFields,
        expiresAt: run.expires_at,
      },
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/precision-runs/:runId/complete', {
  preHandler: requireSession,
  config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const params = z.object({ runId: z.string().uuid() }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const input = precisionRunResultSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const actionHash = sha256(stableJson(input.data));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const selected = await client.query(
      `SELECT m.id, m.seed, m.rules_version, m.content_version, m.initial_state_json, m.result_json, m.status, m.expires_at
       FROM matches m JOIN match_players mp ON mp.match_id = m.id
       WHERE m.id = $1 AND m.mode = 'precision' AND mp.user_id = $2
       FOR UPDATE OF m`,
      [params.data.runId, request.authUser.id],
    );
    if (!selected.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'precision_run_not_found' });
    }
    const run = selected.rows[0];
    if (run.status === 'completed' && run.result_json?.actionHash === actionHash && run.result_json?.verified === true) {
      await client.query('COMMIT');
      return {
        verified: true,
        passed: run.result_json.passed,
        score: run.result_json.score,
        grade: run.result_json.grade,
        finalTick: run.result_json.finalTick,
        finalFingerprint: run.result_json.finalFingerprint,
        replayed: true,
      };
    }
    if (run.status !== 'running') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'precision_run_not_active' });
    }
    if (run.expires_at && new Date(run.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE matches SET status = 'abandoned', finished_at = now() WHERE id = $1", [run.id]);
      await client.query('COMMIT');
      return reply.code(410).send({ error: 'precision_run_expired' });
    }
    const storedChallenge = run.result_json?.challenge;
    const challenge = await restoreRankedPrecisionChallenge(run, storedChallenge);
    if (!challenge) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'precision_rules_unavailable' });
    }
    const verification = verifyPrecisionRun({
      challenge,
      actions: input.data.actions,
      prediction: input.data.prediction,
      finalTick: input.data.finalTick,
    });
    if (!verification.valid) {
      await client.query('ROLLBACK');
      return reply.code(422).send({ error: 'precision_replay_invalid', reason: verification.reason });
    }
    const resultJson = {
      verified: true,
      passed: verification.passed,
      score: verification.score,
      grade: verification.grade,
      challenge: storedChallenge,
      scenarioId: challenge.scenarioId,
      targetPercent: challenge.targetPercent,
      prediction: input.data.prediction,
      improvement: verification.improvement,
      finalMetric: verification.finalMetric,
      finalTick: verification.finalTick,
      finalFingerprint: verification.finalFingerprint,
      rulesVersion: challenge.rulesVersion,
      contentVersion: run.content_version,
      actionHash,
      actions: input.data.actions,
    };
    await client.query(
      `UPDATE matches SET status = 'completed', result_json = $2::jsonb, winner_user_id = $3, finished_at = now() WHERE id = $1`,
      [run.id, JSON.stringify(resultJson), verification.passed ? request.authUser.id : null],
    );
    await client.query(
      'UPDATE match_players SET score = $3, outcome = $4 WHERE match_id = $1 AND user_id = $2',
      [run.id, request.authUser.id, verification.score, verification.passed ? 'win' : 'loss'],
    );
    await client.query(
      `INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted)
       SELECT $1, entry.sequence, $2, entry.tick, entry.payload::jsonb, true
       FROM unnest($3::integer[], $4::integer[], $5::text[]) AS entry(sequence, tick, payload)`,
      [
        run.id,
        request.authUser.id,
        input.data.actions.map((_, index) => index),
        input.data.actions.map((action) => action.atTick),
        input.data.actions.map((action) => JSON.stringify(action)),
      ],
    );
    if (verification.passed) {
      const season = await client.query("SELECT id FROM seasons WHERE slug = $1 AND status = 'active' ORDER BY starts_at DESC LIMIT 1", [storedChallenge.seasonSlug]);
      if (!season.rowCount) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'precision_season_closed' });
      }
      await client.query(
        `INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version)
         VALUES ($1, $2, 'precision', $3, $4, $5)
         ON CONFLICT (season_id, user_id, mode, content_version) DO UPDATE
         SET best_score = GREATEST(leaderboard_entries.best_score, EXCLUDED.best_score),
             verified_match_id = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN EXCLUDED.verified_match_id ELSE leaderboard_entries.verified_match_id END,
             achieved_at = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN now() ELSE leaderboard_entries.achieved_at END`,
        [season.rows[0].id, request.authUser.id, verification.score, run.id, run.content_version],
      );
    }
    await client.query('COMMIT');
    return {
      verified: true,
      passed: verification.passed,
      score: verification.score,
      grade: verification.grade,
      finalTick: verification.finalTick,
      finalFingerprint: verification.finalFingerprint,
      replayed: false,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

async function currentRankedDefenseRelease() {
  // Ranked players share the stable release. A gray release can only affect practice.
  const result = await pool.query(
    `SELECT r.content_version, r.manifest_json, d.content_sha256, d.document_json
     FROM (SELECT content_version, manifest_json FROM content_releases
           WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 1) r
     LEFT JOIN content_world_documents d ON d.content_version = r.content_version AND d.world_id = 'hardware-defense'`,
  );
  const row = result.rows[0];
  const entry = row?.manifest_json?.worlds?.find((item) => item.id === 'hardware-defense' && item.type === 'tower-defense');
  if (!entry || !row.document_json || row.manifest_json.simulationVersion !== SIMULATION_RULES_VERSION ||
      row.manifest_json.contentVersion !== row.content_version || entry.sha256 !== row.content_sha256) return undefined;
  const document = parseWorldDocument('tower-defense', entry.id, row.document_json);
  return document.success ? normalizeDefenseRelease({
    contentVersion: row.content_version, challenge: document.data.challenge,
  }) ?? undefined : undefined;
}

async function archivedRankedDefenseRelease(contentVersion) {
  if (!contentVersion || contentVersion === BUILTIN_DEFENSE_CONTENT_VERSION) return undefined;
  const result = await pool.query(
    `SELECT r.manifest_json, d.content_sha256, d.document_json
     FROM content_releases r
     JOIN content_world_documents d ON d.content_version = r.content_version
     WHERE r.content_version = $1 AND r.status IN ('published', 'retired') AND d.world_id = 'hardware-defense'`,
    [contentVersion],
  );
  const row = result.rows[0];
  const manifest = row?.manifest_json;
  const entry = manifest?.worlds?.find((item) => item.id === 'hardware-defense' && item.type === 'tower-defense');
  if (!row || manifest?.contentVersion !== contentVersion || !entry ||
      typeof entry.sha256 !== 'string' || entry.sha256.toLowerCase() !== row.content_sha256) return null;
  const release = normalizeDefenseRelease({ contentVersion, challenge: row.document_json?.challenge });
  return release ?? null;
}

async function storedRankedDefenseRelease(match) {
  const initialState = match.initial_state_json;
  const release = initialState?.release === undefined ? undefined : normalizeDefenseRelease(initialState.release);
  if (release === null || match.rules_version !== TOWER_DEFENSE_RULES_VERSION ||
      match.content_version !== (release?.contentVersion ?? BUILTIN_DEFENSE_CONTENT_VERSION) ||
      !sameJson(initialState, createTowerDefenseState(release))) return null;
  if (release) {
    const archived = await archivedRankedDefenseRelease(match.content_version);
    if (!archived || !sameJson(release, archived)) return null;
    return archived;
  }
  return release;
}

async function verifyPersistedMultiplayerReplay(match) {
  const multiplayerComponentIds = new Set(['cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu']);
  const reject = (reason) => {
    app.log.warn({ matchId: match.id, reason }, 'multiplayer replay rejected by persisted-state verification');
    return false;
  };
  const data = match.result_json;
  if (!data || match.rules_version !== data.rulesVersion || match.content_version !== data.contentVersion ||
      Number(match.seed) !== data.seed || !sameJson(match.initial_state_json, { seed: Number(match.seed), rulesVersion: match.rules_version }) ||
      !verifyMatchReplay(data)) return reject('match_metadata_or_result_mismatch');
  const [commandResult, voteResult] = await Promise.all([
    pool.query(
      'SELECT sequence, user_id, tick, command_json, accepted FROM match_commands WHERE match_id = $1 ORDER BY sequence',
      [match.id],
    ),
    pool.query('SELECT round_index, side FROM audience_votes WHERE match_id = $1 ORDER BY round_index, side', [match.id]),
  ]);
  const commands = commandResult.rows;
  const votes = voteResult.rows;
  if (!commands.length && data.rounds.length > 0) return reject('missing_commands');
  if (commands.some((row, index) => row.sequence !== index || !row.accepted || !row.command_json || typeof row.command_json !== 'object' || Array.isArray(row.command_json))) return reject('invalid_command_rows');

  const actionByRound = new Map();
  const commandVoteCounts = new Map();
  for (const row of commands) {
    const command = row.command_json;
    if (!Number.isSafeInteger(row.tick) || row.tick < 0 || row.tick >= data.scenarioIds.length) return reject('invalid_command_tick');
    if (command.type === 'submit_action') {
      const allowedKeys = new Set(['type', 'side', 'role', 'roundIndex', 'component', 'repairActionId']);
      if (Object.keys(command).some((key) => !allowedKeys.has(key)) || !multiplayerComponentIds.has(command.component) ||
          (command.roundIndex !== undefined && command.roundIndex !== row.tick)) return reject('invalid_action_payload');
      const expectedEngineerSide = row.tick % 2 === 0 ? 1 : 2;
      const expectedRole = command.side === expectedEngineerSide ? 'engineer' : 'auditor';
      if (![1, 2].includes(command.side) || command.role !== expectedRole ||
          (command.repairActionId !== undefined && (typeof command.repairActionId !== 'string' || command.repairActionId.length > 64))) return reject('invalid_action_role');
      const entries = actionByRound.get(row.tick) ?? [];
      if (entries.some((entry) => entry.command.role === command.role)) return reject('duplicate_action_role');
      entries.push({ command });
      actionByRound.set(row.tick, entries);
    } else if (command.type === 'audience_vote') {
      if (Object.keys(command).length !== 3 || ![1, 2].includes(command.side) ||
          command.roundIndex !== row.tick || command.roundIndex < 0 || command.roundIndex >= data.scenarioIds.length) return reject('invalid_vote_payload');
      const counts = commandVoteCounts.get(command.roundIndex) ?? { 1: 0, 2: 0 };
      counts[command.side] += 1;
      commandVoteCounts.set(command.roundIndex, counts);
    } else return reject('unknown_command_type');
  }

  for (let index = 0; index < data.rounds.length; index += 1) {
    const entries = actionByRound.get(index) ?? [];
    const engineer = entries.find(({ command }) => command.role === 'engineer')?.command;
    const auditor = entries.find(({ command }) => command.role === 'auditor')?.command;
    const round = data.rounds[index];
    if (entries.length !== 2 || !engineer || !auditor ||
        engineer.side !== round.engineerSide || engineer.component !== round.engineer.component ||
        (engineer.repairActionId ?? null) !== (round.engineer.repairActionId ?? null) ||
        auditor.side !== round.auditorSide || auditor.component !== round.auditor.component) return reject('action_log_disagrees_with_round');
  }
  if (data.reason === 'forfeit') {
    const pending = actionByRound.get(data.rounds.length) ?? [];
    if (pending.length > 1 || data.rounds.length >= data.scenarioIds.length) return reject('invalid_forfeit_tail');
  }
  for (const [roundIndex, entries] of actionByRound) {
    if (roundIndex >= data.rounds.length && !(data.reason === 'forfeit' && roundIndex === data.rounds.length && entries.length <= 1)) return reject('unexpected_action_tail');
  }

  const persistedVoteCounts = new Map();
  for (const vote of votes) {
    const counts = persistedVoteCounts.get(vote.round_index) ?? { 1: 0, 2: 0 };
    counts[vote.side] += 1;
    persistedVoteCounts.set(vote.round_index, counts);
  }
  const persistedVoteAggregate = Object.fromEntries([...persistedVoteCounts.entries()]
    .sort(([left], [right]) => left - right)
    .map(([roundIndex, counts]) => [String(roundIndex), counts]));
  const aggregateVotes = Object.fromEntries([...commandVoteCounts.entries()]
    .sort(([left], [right]) => left - right)
    .map(([roundIndex, counts]) => [String(roundIndex), counts]));
  if (!sameJson(aggregateVotes, persistedVoteAggregate)) return reject('vote_log_disagrees_with_vote_rows');
  if (!sameJson(data.audienceVotes ?? {}, aggregateVotes)) return reject('aggregate_vote_count_mismatch');
  for (let index = 0; index < data.rounds.length; index += 1) {
    const expected = commandVoteCounts.get(index) ?? { 1: 0, 2: 0 };
    const actual = data.rounds[index].audienceVotes ?? { 1: 0, 2: 0 };
    if (!sameJson(actual, expected)) return reject('round_vote_count_mismatch');
  }
  return true;
}

app.post('/api/tower-defense-runs', {
  preHandler: requireSession,
  config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
}, async (_request, reply) => {
  const activeSeason = await pool.query("SELECT id, slug FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  if (!activeSeason.rowCount) return reply.code(503).send({ error: 'no_active_season' });
  const season = activeSeason.rows[0];
  const dateKey = new Date().toISOString().slice(0, 10);
  const challenge = { seasonSlug: season.slug, dateKey };
  const release = await currentRankedDefenseRelease();
  const initialState = createTowerDefenseState(release);
  const rulesVersion = TOWER_DEFENSE_RULES_VERSION;
  const contentVersion = release?.contentVersion ?? BUILTIN_DEFENSE_CONTENT_VERSION;
  const seed = randomInt(1, 0xffffffff);
  const nextDay = new Date(dateKey + 'T00:00:00.000Z');
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const expiresAt = nextDay.toISOString();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at) " +
      "VALUES ('tower-defense', 'running', $1, $2, $3, $4::jsonb, $5::jsonb, now(), $6) RETURNING id, seed, expires_at",
      [rulesVersion, contentVersion, seed, JSON.stringify(initialState), JSON.stringify({ challenge }), expiresAt],
    );
    const run = inserted.rows[0];
    await client.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [run.id, _request.authUser.id]);
    await client.query('COMMIT');
    return { run: { id: run.id, seed: Number(run.seed), dateKey, rulesVersion, contentVersion, ...(release ? { release } : {}), expiresAt: run.expires_at } };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

const towerDefenseRunResultSchema = z.object({ replay: z.unknown() }).strict();

app.post('/api/tower-defense-runs/:runId/complete', {
  preHandler: requireSession,
  config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const params = z.object({ runId: z.string().uuid() }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const input = towerDefenseRunResultSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const replay = normalizeTowerDefenseReplay(input.data.replay);
  if (!replay) return reply.code(422).send({ error: 'tower_defense_replay_invalid' });
  const actionHash = sha256(stableJson(replay));
  const verification = replayTowerDefense(replay);
  if (!verification.accepted || !verification.matchesFinalState || !verification.state.finished) {
    return reply.code(422).send({ error: 'tower_defense_replay_invalid', reason: verification.reason ?? 'final_state_mismatch' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const selected = await client.query(
      "SELECT m.id, m.seed, m.rules_version, m.content_version, m.initial_state_json, m.result_json, m.status, m.expires_at " +
      "FROM matches m JOIN match_players mp ON mp.match_id = m.id " +
      "WHERE m.id = $1 AND m.mode = 'tower-defense' AND mp.user_id = $2 FOR UPDATE OF m",
      [params.data.runId, request.authUser.id],
    );
    if (!selected.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'tower_defense_run_not_found' });
    }
    const run = selected.rows[0];
    if (run.status === 'completed' && run.result_json?.actionHash === actionHash && run.result_json?.verified === true) {
      await client.query('COMMIT');
      return { verified: true, won: run.result_json.won, score: run.result_json.score, finalFingerprint: run.result_json.finalFingerprint, replayed: true };
    }
    if (run.status !== 'running') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'tower_defense_run_not_active' });
    }
    if (run.expires_at && new Date(run.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE matches SET status = 'abandoned', finished_at = now() WHERE id = $1", [run.id]);
      await client.query('COMMIT');
      return reply.code(410).send({ error: 'tower_defense_run_expired' });
    }
    const storedChallenge = run.result_json?.challenge;
    const storedRelease = await storedRankedDefenseRelease(run);
    if (!storedChallenge || typeof storedChallenge.seasonSlug !== 'string' ||
        typeof storedChallenge.dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(storedChallenge.dateKey) ||
        storedRelease === null) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'tower_defense_rules_unavailable' });
    }
    if (!sameJson(replay.release ?? null, storedRelease ?? null)) {
      await client.query('ROLLBACK');
      return reply.code(422).send({ error: 'tower_defense_content_mismatch' });
    }
    const state = verification.state;
    const won = state.won;
    const resultJson = {
      verified: true, won, score: state.score, rulesVersion: run.rules_version, contentVersion: run.content_version,
      seed: Number(run.seed), challenge: storedChallenge, finalFingerprint: towerDefenseStateFingerprint(state), actionHash, replay,
    };
    await client.query(
      'UPDATE matches SET status = $2, result_json = $3::jsonb, winner_user_id = $4, finished_at = now() WHERE id = $1',
      [run.id, 'completed', JSON.stringify(resultJson), won ? request.authUser.id : null],
    );
    await client.query(
      'UPDATE match_players SET score = $3, outcome = $4 WHERE match_id = $1 AND user_id = $2',
      [run.id, request.authUser.id, state.score, won ? 'win' : 'loss'],
    );
    await client.query(
      "INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) " +
      "SELECT $1, entry.sequence, $2, entry.tick, entry.payload::jsonb, true " +
      "FROM unnest($3::integer[], $4::integer[], $5::text[]) AS entry(sequence, tick, payload)",
      [run.id, request.authUser.id, replay.commands.map((_, index) => index), replay.commands.map((_, index) => index), replay.commands.map((command) => JSON.stringify(command))],
    );
    if (won) {
      const season = await client.query("SELECT id FROM seasons WHERE slug = $1 AND status = 'active' ORDER BY starts_at DESC LIMIT 1", [storedChallenge.seasonSlug]);
      if (!season.rowCount) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'tower_defense_season_closed' });
      }
      await client.query(
        "INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version) " +
        "VALUES ($1, $2, 'tower-defense', $3, $4, $5) " +
        "ON CONFLICT (season_id, user_id, mode, content_version) DO UPDATE " +
        "SET best_score = GREATEST(leaderboard_entries.best_score, EXCLUDED.best_score), " +
        "verified_match_id = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN EXCLUDED.verified_match_id ELSE leaderboard_entries.verified_match_id END, " +
        "achieved_at = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN now() ELSE leaderboard_entries.achieved_at END",
        [season.rows[0].id, request.authUser.id, state.score, run.id, run.content_version],
      );
    }
    await client.query('COMMIT');
    return { verified: true, won, score: state.score, finalFingerprint: resultJson.finalFingerprint, replayed: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/adventure-runs', {
  preHandler: requireSession,
  config: { rateLimit: { max: 8, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const input = createAdventureRunSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const activeSeason = await pool.query("SELECT id FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  if (!activeSeason.rowCount) return reply.code(503).send({ error: 'no_active_season' });

  const rankedCatalog = await currentRankedAdventureCatalog();
  const releasedMission = rankedCatalog?.missions.find((mission) => mission.world === input.data.worldId);
  const contentVersion = releasedMission ? rankedCatalog.version : BUILTIN_ADVENTURE_CONTENT_VERSION;
  const seed = randomInt(1, 0x1_0000_0000);
  const challenge = createAdventureChallenge(input.data.worldId, seed, releasedMission);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO matches
         (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at)
       VALUES ('adventure', 'running', $1, $2, $3, $4::jsonb, $5::jsonb, now(), now() + interval '2 hours')
       RETURNING id, expires_at`,
      [
        challenge.rulesVersion,
        contentVersion,
        challenge.seed,
        JSON.stringify(challenge.baseState),
        JSON.stringify({ challenge: { worldId: input.data.worldId, seed, contentVersion, mission: challenge.mission } }),
      ],
    );
    const match = inserted.rows[0];
    await client.query(
      'INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)',
      [match.id, request.authUser.id],
    );
    await client.query('COMMIT');
    return {
      run: {
        id: match.id,
        worldId: input.data.worldId,
        seed: challenge.seed,
        rulesVersion: challenge.rulesVersion,
        contentVersion,
        expiresAt: match.expires_at,
        mission: challenge.mission,
      },
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/adventure-runs/:runId/complete', {
  preHandler: requireSession,
  config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const params = z.object({ runId: z.string().uuid() }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const input = finishAdventureRunSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const actionsHash = sha256(JSON.stringify(input.data.actions));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const selected = await client.query(
      `SELECT m.id, m.seed, m.rules_version, m.content_version, m.initial_state_json, m.result_json, m.status, m.expires_at
       FROM matches m
       JOIN match_players mp ON mp.match_id = m.id
       WHERE m.id = $1 AND m.mode = 'adventure' AND mp.user_id = $2
       FOR UPDATE OF m`,
      [params.data.runId, request.authUser.id],
    );
    if (!selected.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'adventure_run_not_found' });
    }
    const run = selected.rows[0];
    if (run.status === 'completed' && run.result_json?.actionHash === actionsHash && run.result_json?.verified === true) {
      await client.query('COMMIT');
      return {
        verified: true,
        score: run.result_json.score,
        finalTick: run.result_json.finalTick,
        finalFingerprint: run.result_json.finalFingerprint,
        replayed: true,
      };
    }
    if (run.status !== 'running') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'adventure_run_not_active' });
    }
    const challenge = run.result_json?.challenge;
    if (!challenge || challenge.worldId !== challenge.mission?.world ||
        (challenge.contentVersion !== undefined && challenge.contentVersion !== run.content_version) ||
        run.rules_version !== 'pc-world-adventure-1') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'adventure_rules_unavailable' });
    }
    if (run.expires_at && new Date(run.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE matches SET status = 'abandoned', finished_at = now() WHERE id = $1", [run.id]);
      await client.query('COMMIT');
      return reply.code(410).send({ error: 'adventure_run_expired' });
    }

    const verification = verifyAdventureActionLog({
      baseState: run.initial_state_json,
      mission: challenge.mission,
      actions: input.data.actions,
    });
    if (!verification.valid) {
      await client.query('ROLLBACK');
      return reply.code(422).send({ error: 'adventure_replay_invalid', reason: verification.reason });
    }
    if (verification.missionId !== challenge.worldId || verification.rulesVersion !== run.rules_version) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'adventure_rules_mismatch' });
    }

    const season = await client.query("SELECT id FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
    if (!season.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(503).send({ error: 'no_active_season' });
    }
    const resultJson = {
      verified: true,
      worldId: challenge.worldId,
      challenge: {
        worldId: challenge.worldId,
        seed: Number(run.seed),
        contentVersion: run.content_version,
        mission: challenge.mission,
      },
      score: verification.score,
      approach: verification.approach,
      finalTick: verification.finalTick,
      finalFingerprint: verification.finalFingerprint,
      scans: verification.scans,
      wrongPredictions: verification.wrongPredictions,
      observations: verification.observations,
      rulesVersion: verification.rulesVersion,
      contentVersion: run.content_version,
      actionHash: actionsHash,
      actions: input.data.actions,
    };
    await client.query(
      `UPDATE matches
       SET status = 'completed', result_json = $2::jsonb, winner_user_id = $3, finished_at = now()
       WHERE id = $1`,
      [run.id, JSON.stringify(resultJson), request.authUser.id],
    );
    await client.query(
      "UPDATE match_players SET score = $3, outcome = 'win' WHERE match_id = $1 AND user_id = $2",
      [run.id, request.authUser.id, verification.score],
    );
    await client.query(
      `INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted)
       SELECT $1, entry.sequence, $2, entry.tick, entry.payload::jsonb, true
       FROM unnest($3::integer[], $4::integer[], $5::text[]) AS entry(sequence, tick, payload)`,
      [
        run.id,
        request.authUser.id,
        input.data.actions.map((_, index) => index),
        input.data.actions.map((action) => action.atTick),
        input.data.actions.map((action) => JSON.stringify(action)),
      ],
    );
    await client.query(
      `INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version)
       VALUES ($1, $2, 'adventure', $3, $4, $5)
       ON CONFLICT (season_id, user_id, mode, content_version) DO UPDATE
       SET best_score = GREATEST(leaderboard_entries.best_score, EXCLUDED.best_score),
           verified_match_id = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN EXCLUDED.verified_match_id ELSE leaderboard_entries.verified_match_id END,
           achieved_at = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN now() ELSE leaderboard_entries.achieved_at END`,
      [season.rows[0].id, request.authUser.id, verification.score, run.id, run.content_version],
    );
    await client.query('COMMIT');
    return {
      verified: true,
      score: verification.score,
      finalTick: verification.finalTick,
      finalFingerprint: verification.finalFingerprint,
      replayed: false,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

const BUILTIN_BUILD_CONTENT_VERSION = 'builtin-build-v41';
const BUILD_RULES_VERSION = 'pcw-build-v41';

async function rankedBuildChallenge(challengeId) {
  // This locally bundled practice is deliberately outside ranked content releases.
  if (['BUILD-IGPU-001', 'BUILD-BANDWIDTH-001', 'BUILD-STORLINK-001'].includes(challengeId)) return null;
  const builtin = buildChallenges.find((challenge) => challenge.id === challengeId);
  if (!builtin) return null;

  const releaseResult = await pool.query(
    "SELECT content_version, manifest_json FROM content_releases WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 1",
  );
  const release = releaseResult.rows[0];
  if (!release) return { contentVersion: BUILTIN_BUILD_CONTENT_VERSION, challenge: builtin };
  const worldId = challengeId.toLowerCase();
  const manifest = release.manifest_json;
  const entry = manifest?.worlds?.find((world) => world.id === worldId && world.type === 'builder');
  if (manifest?.contentVersion !== release.content_version || manifest?.simulationVersion !== SIMULATION_RULES_VERSION ||
      !entry || !/^[a-f0-9]{64}$/.test(entry.sha256 ?? '')) return null;

  const documentResult = await pool.query(
    'SELECT content_sha256, document_json FROM content_world_documents WHERE content_version = $1 AND world_id = $2',
    [release.content_version, worldId],
  );
  const documentRow = documentResult.rows[0];
  if (!documentRow || documentRow.content_sha256 !== entry.sha256) return null;
  const parsed = buildChallengeWorldDocumentSchema.safeParse(documentRow.document_json);
  if (!parsed.success || parsed.data.challenge.id !== challengeId) return null;
  return {
    contentVersion: release.content_version + '-hw' + CURRENT_HARDWARE_CATALOG_VERSION,
    challenge: parsed.data.challenge,
  };
}

app.post('/api/build-submissions', {
  preHandler: requireSession,
  config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
}, async (request, reply) => {
  const input = buildSubmissionSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  if (['BUILD-IGPU-001', 'BUILD-BANDWIDTH-001', 'BUILD-STORLINK-001'].includes(input.data.challengeId)) return reply.code(422).send({ error: 'build_practice_not_ranked' });
  const ranked = await rankedBuildChallenge(input.data.challengeId);
  if (!ranked) return reply.code(503).send({ error: 'build_challenge_unavailable' });
  if (input.data.contentVersion !== ranked.contentVersion) return reply.code(409).send({ error: 'build_content_not_ranked' });

  for (const { id } of getBuildCategories(ranked.challenge)) {
    if (!getBuildHardwarePart(id, input.data.selection[id] ?? '')) {
      return reply.code(422).send({ error: 'invalid_build_selection' });
    }
  }
  const evaluation = evaluateBuild(input.data.selection, ranked.challenge, CURRENT_HARDWARE_CATALOG_VERSION);
  if (!evaluation.passed) return reply.code(422).send({ error: 'build_requirements_not_met', issues: evaluation.issues });
  const activeSeason = await pool.query("SELECT id FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  if (!activeSeason.rowCount) return reply.code(503).send({ error: 'no_active_season' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const seasonId = activeSeason.rows[0].id;
    const replay = {
      mode: 'build',
      verified: true,
      challengeId: input.data.challengeId,
      contentVersion: ranked.contentVersion,
      hardwareCatalogVersion: CURRENT_HARDWARE_CATALOG_VERSION,
      selection: selectBuildParts(ranked.challenge, input.data.selection),
      evaluation,
    };
    const replayHash = sha256(JSON.stringify(replay));
    const inserted = await client.query(
      `INSERT INTO matches
         (mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at)
       VALUES ('build', 'completed', $1, $2, 0, $3::jsonb, $4::jsonb, $5, now(), now())
       RETURNING id`,
      [BUILD_RULES_VERSION, ranked.contentVersion, JSON.stringify({ challengeId: input.data.challengeId, challenge: ranked.challenge }),
        JSON.stringify({ ...replay, replayHash }), request.authUser.id],
    );
    const matchId = inserted.rows[0].id;
    await client.query('INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, $3, \'win\')',
      [matchId, request.authUser.id, evaluation.score]);
    await client.query(
      'INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, 0, $2, 0, $3::jsonb, true)',
      [matchId, request.authUser.id, JSON.stringify({ type: 'submit-build', ...replay, replayHash })],
    );
    const best = await client.query(
      `INSERT INTO build_leaderboard_entries (season_id, user_id, challenge_id, content_version, best_score, verified_match_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (season_id, user_id, challenge_id, content_version) DO UPDATE
       SET best_score = EXCLUDED.best_score, verified_match_id = EXCLUDED.verified_match_id, achieved_at = now()
       WHERE EXCLUDED.best_score > build_leaderboard_entries.best_score
       RETURNING verified_match_id`,
      [seasonId, request.authUser.id, input.data.challengeId, ranked.contentVersion, evaluation.score, matchId],
    );
    await client.query('COMMIT');
    return { verified: true, challengeId: input.data.challengeId, score: evaluation.score, personalBest: best.rowCount === 1, replayId: matchId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

async function leaderboardContentVersion(mode) {
  if (mode === 'tower-defense') return (await currentRankedDefenseRelease())?.contentVersion ?? BUILTIN_DEFENSE_CONTENT_VERSION;
  if (mode === 'precision') return (await currentRankedPrecisionCatalog())?.version ?? BUILTIN_PRECISION_CONTENT_VERSION;
  if (mode === 'adventure') return (await currentRankedAdventureCatalog())?.version ?? BUILTIN_ADVENTURE_CONTENT_VERSION;
  return '';
}

app.get('/api/leaderboards', async (request, reply) => {
  const query = leaderboardQuerySchema.safeParse(request.query);
  if (!query.success) return sendValidationError(reply, query);
  let seasonId = null;
  if (query.data.season) {
    const season = await pool.query('SELECT id FROM seasons WHERE slug = $1', [query.data.season]);
    if (!season.rowCount) return reply.code(404).send({ error: 'season_not_found' });
    seasonId = season.rows[0].id;
  } else {
    const active = await pool.query("SELECT id FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
    seasonId = active.rows[0]?.id ?? null;
  }
  if (query.data.mode === 'build') {
    const challengeId = query.data.challengeId ?? 'BUILD-1080P-001';
    const ranked = await rankedBuildChallenge(challengeId);
    if (!ranked) return reply.code(503).send({ error: 'build_challenge_unavailable' });
    const entries = await pool.query(
      `SELECT row_number() OVER (ORDER BY le.best_score DESC, le.achieved_at ASC, le.user_id ASC) AS rank,
         p.nickname, 'build' AS mode, le.best_score, le.achieved_at, le.verified_match_id AS replay_id
       FROM build_leaderboard_entries le
       JOIN player_profiles p ON p.user_id = le.user_id AND p.leaderboard_public = true
       JOIN users u ON u.id = le.user_id AND u.status = 'active'
       WHERE le.challenge_id = $1 AND ($2::uuid IS NULL OR le.season_id = $2)
         AND le.content_version = $3 AND le.verified_match_id IS NOT NULL
       ORDER BY le.best_score DESC, le.achieved_at ASC, le.user_id ASC
       LIMIT $4`,
      [challengeId, seasonId, ranked.contentVersion, query.data.limit],
    );
    return { mode: 'build', challengeId, season: query.data.season ?? null, entries: entries.rows };
  }
  const contentVersion = await leaderboardContentVersion(query.data.mode);
  const entries = await pool.query(
    `SELECT row_number() OVER (ORDER BY le.best_score DESC, le.achieved_at ASC, le.user_id ASC) AS rank,
       p.nickname, le.mode, le.best_score, le.achieved_at, le.verified_match_id AS replay_id
     FROM leaderboard_entries le
     JOIN player_profiles p ON p.user_id = le.user_id AND p.leaderboard_public = true
     JOIN users u ON u.id = le.user_id AND u.status = 'active'
     WHERE le.mode = $1 AND ($2::uuid IS NULL OR le.season_id = $2)
       AND le.verified_match_id IS NOT NULL AND le.content_version = $4
     ORDER BY le.best_score DESC, le.achieved_at ASC, le.user_id ASC
     LIMIT $3`,
    [query.data.mode, seasonId, query.data.limit, contentVersion],
  );
  return { mode: query.data.mode, season: query.data.season ?? null, entries: entries.rows };
});

app.get('/api/leaderboards/me', { preHandler: requireSession }, async (request, reply) => {
  const query = personalLeaderboardQuerySchema.safeParse(request.query);
  if (!query.success) return sendValidationError(reply, query);
  reply.header('Cache-Control', 'private, no-store').header('Vary', 'Cookie');
  const profile = await pool.query('SELECT leaderboard_public FROM player_profiles WHERE user_id = $1', [request.authUser.id]);
  if (!profile.rowCount || profile.rows[0].leaderboard_public !== true) {
    return { mode: query.data.mode, season: null, public: false, rank: null, bestScore: null, totalPlayers: 0 };
  }
  const activeSeason = await pool.query("SELECT id, slug FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  if (!activeSeason.rowCount) {
    return { mode: query.data.mode, season: null, public: true, rank: null, bestScore: null, totalPlayers: 0 };
  }
  const challengeId = query.data.mode === 'build' ? query.data.challengeId ?? 'BUILD-1080P-001' : null;
  const buildRelease = challengeId ? await rankedBuildChallenge(challengeId) : null;
  if (challengeId && !buildRelease) return reply.code(503).send({ error: 'build_challenge_unavailable' });
  const contentVersion = buildRelease?.contentVersion ?? await leaderboardContentVersion(query.data.mode);
  const standing = challengeId ? await pool.query(
    `WITH ranked AS (
       SELECT row_number() OVER (ORDER BY le.best_score DESC, le.achieved_at ASC, le.user_id ASC)::int AS rank,
         count(*) OVER ()::int AS total_players, le.user_id, le.best_score
       FROM build_leaderboard_entries le
       JOIN player_profiles p ON p.user_id = le.user_id AND p.leaderboard_public = true
       JOIN users u ON u.id = le.user_id AND u.status = 'active'
       WHERE le.season_id = $1 AND le.content_version = $2 AND le.challenge_id = $3
         AND le.verified_match_id IS NOT NULL
     )
     SELECT rank, total_players, best_score FROM ranked WHERE user_id = $4`,
    [activeSeason.rows[0].id, contentVersion, challengeId, request.authUser.id],
  ) : await pool.query(
    `WITH ranked AS (
       SELECT row_number() OVER (ORDER BY le.best_score DESC, le.achieved_at ASC, le.user_id ASC)::int AS rank,
         count(*) OVER ()::int AS total_players, le.user_id, le.best_score
       FROM leaderboard_entries le
       JOIN player_profiles p ON p.user_id = le.user_id AND p.leaderboard_public = true
       JOIN users u ON u.id = le.user_id AND u.status = 'active'
       WHERE le.mode = $4 AND le.season_id = $1
         AND le.verified_match_id IS NOT NULL AND le.content_version = $2
     )
     SELECT rank, total_players, best_score FROM ranked WHERE user_id = $3`,
    [activeSeason.rows[0].id, contentVersion, request.authUser.id, query.data.mode],
  );
  const row = standing.rows[0];
  return {
    mode: query.data.mode,
    season: activeSeason.rows[0].slug,
    public: true,
    rank: row ? Number(row.rank) : null,
    bestScore: row ? Number(row.best_score) : null,
    totalPlayers: row ? Number(row.total_players) : 0,
  };
});

app.get('/api/content/latest', async (request, reply) => {
  await attachOptionalSession(request);
  reply.header('Cache-Control', 'private, no-store').header('Vary', 'Cookie');
  return { release: await currentContentRelease(request.authUser?.id ?? null) };
});

app.get('/api/content/:version/worlds/:worldId', {
  config: { rateLimit: { max: 1200, timeWindow: '1 minute', keyGenerator: request => 'content-read:' + request.ip } },
}, async (request, reply) => {
  await attachOptionalSession(request);
  const params = z.object({
    version: z.string().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
    worldId: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
  }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const result = await pool.query(
    'SELECT d.content_version, d.world_id, d.content_sha256, d.document_json, r.status AS release_status, r.rollout_percent ' +
    'FROM content_world_documents d ' +
    'JOIN content_releases r ON r.content_version = d.content_version ' +
    'WHERE d.content_version = $1 AND d.world_id = $2 AND r.status = ANY($3::text[])',
    [params.data.version, params.data.worldId, ['published', 'retired', 'gray']],
  );
  if (!result.rowCount) return reply.code(404).send({ error: 'content_world_not_found' });
  const row = result.rows[0];
  if (row.release_status === 'gray') {
    const bucket = rolloutBucket(request.authUser?.id, row.content_version);
    if (bucket === null || bucket >= row.rollout_percent) return reply.code(404).send({ error: 'content_world_not_found' });
    reply.header('Cache-Control', 'private, no-store').header('Vary', 'Cookie');
  }
  return { contentVersion: row.content_version, worldId: row.world_id, contentHash: row.content_sha256, document: row.document_json };
});

app.get('/api/content/:version/assets/:assetId', {
  config: { rateLimit: { max: 120, timeWindow: '1 minute', keyGenerator: request => 'content-asset:' + request.ip } },
}, async (request, reply) => {
  await attachOptionalSession(request);
  const params = z.object({
    version: z.string().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
    assetId: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
  }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const result = await pool.query(
    'SELECT a.content_version, a.asset_id, a.asset_path, a.content_sha256, a.content_type, a.byte_length, a.asset_bytes, r.status AS release_status, r.rollout_percent ' +
    'FROM content_assets a ' +
    'JOIN content_releases r ON r.content_version = a.content_version ' +
    "WHERE a.content_version = $1 AND a.asset_id = $2 AND r.status = ANY($3::text[])",
    [params.data.version, params.data.assetId, ['published', 'retired', 'gray']],
  );
  if (!result.rowCount) return reply.code(404).send({ error: 'content_asset_not_found' });
  const asset = result.rows[0];
  if (asset.release_status === 'gray') {
    const bucket = rolloutBucket(request.authUser?.id, asset.content_version);
    if (bucket === null || bucket >= asset.rollout_percent) return reply.code(404).send({ error: 'content_asset_not_found' });
    reply.header('Cache-Control', 'private, no-store').header('Vary', 'Cookie');
  }
  const etag = `"${asset.content_sha256}"`;
  if (request.headers['if-none-match'] === etag) return reply.code(304).header('ETag', etag).send();
  if (asset.asset_bytes.length !== asset.byte_length || sha256(asset.asset_bytes) !== asset.content_sha256) {
    return reply.code(409).send({ error: 'content_asset_integrity_failed' });
  }
  return reply
    .type(asset.content_type)
    .header('ETag', etag)
    .header('Cache-Control', asset.release_status === 'gray' ? 'private, no-store' : 'public, max-age=31536000, immutable')
    .header('X-Content-Type-Options', 'nosniff')
    .header('Content-Length', String(asset.byte_length))
    .send(asset.asset_bytes);
});

app.get('/api/admin/ops/access', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.OPS_READ),
  config: { rateLimit: { max: 120, timeWindow: '1 hour' } },
}, async (request) => ({
  role: request.adminPrincipal.role,
  canManageSeasons: request.adminPermissions.includes(ADMIN_PERMISSION.SEASON_MANAGE),
  canManageCredentials: request.adminPermissions.includes(ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE),
  canManageAccounts: request.adminPermissions.includes(ADMIN_PERMISSION.ACCOUNT_AUDIT),
}));

app.get('/api/admin/ops/credentials', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE),
  config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
}, async () => {
  const result = await pool.query(
    `SELECT id, key_id, label, role, issued_by_key_id, created_at, expires_at, revoked_at
     FROM admin_credentials ORDER BY created_at DESC LIMIT 100`,
  );
  return { credentials: result.rows };
});

app.post('/api/admin/ops/credentials', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE),
  config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const input = createAdminCredentialSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const id = randomUUID();
  const token = 'pcwo_' + randomBytes(32).toString('base64url');
  const keyId = sha256(token).slice(0, 16);
  const expiresAt = new Date(Date.now() + input.data.expiresInDays * 24 * 60 * 60_000);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO admin_credentials (id, token_hash, key_id, label, role, issued_by_key_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, key_id, label, role, issued_by_key_id, created_at, expires_at, revoked_at`,
      [id, sha256(token), keyId, input.data.label, input.data.role, request.adminPrincipal.keyId, expiresAt],
    );
    await client.query(
      "INSERT INTO ops_audit_events (action, target_type, target_id, actor_role, actor_key_id, detail_json) VALUES ('admin_credential_issued', 'admin_credential', $1, $2, $3, $4::jsonb)",
      [id, request.adminPrincipal.role, request.adminPrincipal.keyId, JSON.stringify({ label: input.data.label, role: input.data.role, expiresAt })],
    );
    await client.query('COMMIT');
    return reply.code(201).send({ credential: { ...inserted.rows[0], token } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.delete('/api/admin/ops/credentials/:id', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE),
  config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const selected = await client.query(
      'SELECT id, label, role, key_id, revoked_at FROM admin_credentials WHERE id = $1 FOR UPDATE',
      [params.data.id],
    );
    if (!selected.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'admin_credential_not_found' });
    }
    const credential = selected.rows[0];
    if (credential.revoked_at) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'admin_credential_already_revoked' });
    }
    await client.query('UPDATE admin_credentials SET revoked_at = now() WHERE id = $1', [credential.id]);
    await client.query(
      "INSERT INTO ops_audit_events (action, target_type, target_id, actor_role, actor_key_id, detail_json) VALUES ('admin_credential_revoked', 'admin_credential', $1, $2, $3, $4::jsonb)",
      [credential.id, request.adminPrincipal.role, request.adminPrincipal.keyId, JSON.stringify({ label: credential.label, role: credential.role, keyId: credential.key_id })],
    );
    await client.query('COMMIT');
    return { revoked: true, id: credential.id, keyId: credential.key_id };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.get('/api/admin/ops/accounts', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.ACCOUNT_AUDIT),
  config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const query = accountAuditQuerySchema.safeParse(request.query);
  if (!query.success) return sendValidationError(reply, query);
  const searchTerm = query.data.q.toLowerCase();
  const result = await pool.query(
    `SELECT u.id, u.email, u.status, u.created_at, (u.email_verified_at IS NOT NULL) AS email_verified,
       p.nickname,
       (SELECT max(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen_at,
       COALESCE((SELECT revision FROM cloud_saves c WHERE c.user_id = u.id), 0) AS cloud_revision,
       (SELECT count(*)::int FROM match_players mp WHERE mp.user_id = u.id) AS match_count
     FROM users u
     JOIN player_profiles p ON p.user_id = u.id
     WHERE u.email = $1 OR starts_with(lower(p.nickname), $1)
     ORDER BY (u.email = $1) DESC, u.created_at DESC
     LIMIT 25`,
    [searchTerm],
  );
  return {
    accounts: result.rows.map(({ email, ...account }) => ({ ...account, email_hint: maskEmail(email) })),
  };
});

app.patch('/api/admin/ops/accounts/:id', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.ACCOUNT_AUDIT),
  config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).strict().safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const input = accountTransitionSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const selected = await client.query('SELECT id, status FROM users WHERE id = $1 FOR UPDATE', [params.data.id]);
    if (!selected.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'account_not_found' });
    }
    const account = selected.rows[0];
    if (account.status === 'deleted') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'deleted_account_cannot_be_restored' });
    }
    if (account.status === input.data.status) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'account_status_unchanged' });
    }

    const nextAccount = await client.query(
      'UPDATE users SET status = $2, updated_at = now() WHERE id = $1 RETURNING id, status',
      [account.id, input.data.status],
    );
    let revokedSessions = 0;
    let voidedMatches = 0;
    let action = 'account_reactivated';
    if (input.data.status === 'suspended') {
      action = 'account_suspended';
      const revoked = await client.query(
        "WITH revoked AS (DELETE FROM sessions WHERE user_id = $1 RETURNING token_hash) SELECT pg_notify('pcworld_session_revoked', 'session:' || token_hash) FROM revoked",
        [account.id],
      );
      revokedSessions = revoked.rowCount;
      const activeMatches = await client.query(
        "SELECT m.id FROM matches m JOIN match_players mp ON mp.match_id = m.id WHERE mp.user_id = $1 AND m.status IN ('waiting', 'running') FOR UPDATE OF m",
        [account.id],
      );
      const matchIds = activeMatches.rows.map((match) => match.id);
      if (matchIds.length) {
        const voided = await client.query(
          "UPDATE matches SET status = 'void', result_json = $2::jsonb, winner_user_id = NULL, expires_at = NULL, finished_at = now() WHERE id = ANY($1::uuid[])",
          [matchIds, JSON.stringify({ reason: 'account-suspended' })],
        );
        voidedMatches = voided.rowCount;
        await client.query('UPDATE match_players SET score = NULL, outcome = NULL WHERE match_id = ANY($1::uuid[])', [matchIds]);
        await client.query('DELETE FROM match_commands WHERE match_id = ANY($1::uuid[])', [matchIds]);
        await client.query('DELETE FROM audience_votes WHERE match_id = ANY($1::uuid[])', [matchIds]);
      }
      await client.query("SELECT pg_notify('pcworld_session_revoked', $1)", ['suspended:' + account.id]);
    }

    await client.query(
      'INSERT INTO ops_audit_events (action, target_type, target_id, actor_role, actor_key_id, detail_json) VALUES ($1, $2, $3, $4, $5, $6::jsonb)',
      [action, 'account', account.id, request.adminPrincipal.role, request.adminPrincipal.keyId, JSON.stringify({ previousStatus: account.status, status: input.data.status, reason: input.data.reason, revokedSessions, voidedMatches })],
    );
    await client.query('COMMIT');
    return { account: nextAccount.rows[0], revokedSessions, voidedMatches };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.get('/api/admin/ops/seasons', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.OPS_READ),
  config: { rateLimit: { max: 120, timeWindow: '1 hour' } },
}, async () => {
  const result = await pool.query(
    `SELECT s.id, s.slug, s.starts_at, s.ends_at, s.status, s.created_at,
       (SELECT count(*)::int FROM leaderboard_entries le WHERE le.season_id = s.id) +
       (SELECT count(*)::int FROM build_leaderboard_entries ble WHERE ble.season_id = s.id) AS score_entries,
       (SELECT count(DISTINCT verified_match_id)::int FROM (
          SELECT verified_match_id FROM leaderboard_entries WHERE season_id = s.id
          UNION
          SELECT verified_match_id FROM build_leaderboard_entries WHERE season_id = s.id
        ) season_runs WHERE verified_match_id IS NOT NULL) AS verified_matches
     FROM seasons s ORDER BY s.starts_at DESC, s.created_at DESC LIMIT 100`,
  );
  return { seasons: result.rows };
});

app.post('/api/admin/ops/seasons', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.SEASON_MANAGE),
  config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const input = createSeasonSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      "INSERT INTO seasons (slug, starts_at, ends_at, status) VALUES ($1, $2, $3, 'scheduled') RETURNING id, slug, starts_at, ends_at, status, created_at",
      [input.data.slug, input.data.startsAt, input.data.endsAt],
    );
    const season = inserted.rows[0];
    await client.query(
      "INSERT INTO ops_audit_events (action, target_type, target_id, actor_role, actor_key_id, detail_json) VALUES ('season_created', 'season', $1, $2, $3, $4::jsonb)",
      [season.id, request.adminPrincipal.role, request.adminPrincipal.keyId, JSON.stringify({ slug: season.slug, startsAt: season.starts_at, endsAt: season.ends_at })],
    );
    await client.query('COMMIT');
    return reply.code(201).send({ season });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (error.code === '23505') return reply.code(409).send({ error: 'season_slug_exists' });
    throw error;
  } finally {
    client.release();
  }
});

app.patch('/api/admin/ops/seasons/:id', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.SEASON_MANAGE),
  config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
  if (!params.success) return sendValidationError(reply, params);
  const input = seasonTransitionSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT id, slug, starts_at, ends_at, status FROM seasons WHERE id = $1 FOR UPDATE', [params.data.id]);
    if (!found.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'season_not_found' });
    }
    const current = found.rows[0];
    if (current.status === 'closed') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'season_closed' });
    }
    if (input.data.status === 'active') {
      const now = Date.now();
      if (new Date(current.starts_at).getTime() > now || new Date(current.ends_at).getTime() <= now) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'season_outside_active_window' });
      }
      const otherActive = await client.query("SELECT id FROM seasons WHERE status = 'active' AND id <> $1 LIMIT 1", [current.id]);
      if (otherActive.rowCount) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'another_season_active' });
      }
    }
    if (current.status === input.data.status) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'season_transition_unchanged' });
    }
    const updated = await client.query(
      'UPDATE seasons SET status = $2 WHERE id = $1 RETURNING id, slug, starts_at, ends_at, status, created_at',
      [current.id, input.data.status],
    );
    const action = input.data.status === 'active' ? 'season_activated' : 'season_closed';
    await client.query(
      'INSERT INTO ops_audit_events (action, target_type, target_id, actor_role, actor_key_id, detail_json) VALUES ($1, \'season\', $2, $3, $4, $5::jsonb)',
      [action, current.id, request.adminPrincipal.role, request.adminPrincipal.keyId, JSON.stringify({ previousStatus: current.status, status: input.data.status })],
    );
    await client.query('COMMIT');
    return { season: updated.rows[0] };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    if (error.code === '23505') return reply.code(409).send({ error: 'another_season_active' });
    throw error;
  } finally {
    client.release();
  }
});

app.get('/api/admin/ops/matches', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.OPS_READ),
  config: { rateLimit: { max: 120, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const query = operationsListSchema.safeParse(request.query);
  if (!query.success) return sendValidationError(reply, query);
  const result = await pool.query(
    `SELECT m.id, m.mode, m.status, m.rules_version, m.content_version, m.seed, m.created_at, m.started_at, m.finished_at,
       COALESCE(jsonb_agg(jsonb_build_object('side', mp.side, 'nickname', COALESCE(pp.nickname, '玩家'), 'score', mp.score, 'outcome', mp.outcome) ORDER BY mp.side)
         FILTER (WHERE mp.match_id IS NOT NULL), '[]'::jsonb) AS players,
       (SELECT count(*)::int FROM match_commands mc WHERE mc.match_id = m.id) AS command_count,
       (SELECT count(*)::int FROM match_commands mc WHERE mc.match_id = m.id AND mc.accepted = false) AS rejected_command_count
     FROM matches m
     LEFT JOIN match_players mp ON mp.match_id = m.id
     LEFT JOIN player_profiles pp ON pp.user_id = mp.user_id
     GROUP BY m.id ORDER BY m.created_at DESC LIMIT $1`,
    [query.data.limit],
  );
  return { matches: result.rows };
});

app.get('/api/admin/ops/audit', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.OPS_READ),
  config: { rateLimit: { max: 120, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const query = operationsListSchema.safeParse(request.query);
  if (!query.success) return sendValidationError(reply, query);
  const result = await pool.query(
    'SELECT id, action, target_type, target_id, actor_role, actor_key_id, detail_json, created_at FROM ops_audit_events ORDER BY created_at DESC, id DESC LIMIT $1',
    [query.data.limit],
  );
  const canViewAccountAudit = request.adminPermissions.includes(ADMIN_PERMISSION.ACCOUNT_AUDIT);
  return {
    events: result.rows.map((event) => event.target_type === 'account' && !canViewAccountAudit
      ? { ...event, target_id: '[restricted]', detail_json: { restricted: true } }
      : event),
  };
});

app.get('/api/admin/content/shared-draft', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.PUBLISH),
}, async (_request, reply) => {
  reply.header('Cache-Control', 'no-store');
  const result = await pool.query('SELECT revision, payload, updated_at FROM shared_content_studio_draft WHERE singleton = true');
  return { draft: result.rows[0] ?? null };
});

app.put('/api/admin/content/shared-draft', {
  bodyLimit: 100_000_000,
  onRequest: requireAdminPermission(ADMIN_PERMISSION.PUBLISH),
  config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const { revision, payload } = request.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647 || !validStudioDraft(payload))
    return reply.code(400).send({ error: 'invalid_studio_draft' });
  const result = revision === 0
    ? await pool.query('INSERT INTO shared_content_studio_draft (singleton, revision, payload) VALUES (true, 1, $1::jsonb) ON CONFLICT DO NOTHING RETURNING revision, updated_at', [JSON.stringify(payload)])
    : await pool.query('UPDATE shared_content_studio_draft SET revision = revision + 1, payload = $1::jsonb, updated_at = now() WHERE singleton = true AND revision = $2 RETURNING revision, updated_at', [JSON.stringify(payload), revision]);
  if (!result.rowCount) return reply.code(409).send({ error: 'studio_draft_conflict' });
  return { draft: result.rows[0] };
});

app.get('/api/admin/content/draft', {
  onRequest: requireAdminPermission(ADMIN_PERMISSION.PUBLISH),
}, async (request, reply) => {
  reply.header('Cache-Control', 'no-store');
  const result = await pool.query('SELECT revision, payload, updated_at FROM content_studio_drafts WHERE owner_key_id = $1', [request.adminPrincipal.keyId]);
  return { draft: result.rows[0] ?? null };
});

app.put('/api/admin/content/draft', {
  bodyLimit: 100_000_000,
  onRequest: requireAdminPermission(ADMIN_PERMISSION.PUBLISH),
  config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const { revision, payload } = request.body ?? {};
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647 || !validStudioDraft(payload))
    return reply.code(400).send({ error: 'invalid_studio_draft' });
  const key = request.adminPrincipal.keyId;
  const result = revision === 0
    ? await pool.query('INSERT INTO content_studio_drafts (owner_key_id, revision, payload) VALUES ($1, 1, $2::jsonb) ON CONFLICT DO NOTHING RETURNING revision, updated_at', [key, JSON.stringify(payload)])
    : await pool.query('UPDATE content_studio_drafts SET revision = revision + 1, payload = $2::jsonb, updated_at = now() WHERE owner_key_id = $1 AND revision = $3 RETURNING revision, updated_at', [key, JSON.stringify(payload), revision]);
  if (!result.rowCount) return reply.code(409).send({ error: 'studio_draft_conflict' });
  return { draft: result.rows[0] };
});

app.get('/api/admin/content/releases', {
  config: { rateLimit: { max: 120, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const authError = await adminAuthorizationError(request, ADMIN_PERMISSION.READ);
  if (authError) return reply.code(authError.status).send({ error: authError.error });
  const result = await pool.query(
    "SELECT content_version, manifest_hash, status, published_at, created_at, rollout_percent, submitted_by_role, reviewed_by_role, reviewed_at, review_note, manifest_json->>'releaseNotes' AS release_notes, " +
      "jsonb_array_length(manifest_json->'worlds') AS world_count, jsonb_array_length(manifest_json->'assets') AS asset_count " +
      'FROM content_releases ORDER BY created_at DESC, content_version DESC LIMIT 200',
  );
  const permissions = request.adminPermissions ?? [];
  return {
    releases: result.rows,
    permissions: {
      role: request.adminPrincipal?.role ?? 'owner',
      canPublish: permissions.includes(ADMIN_PERMISSION.PUBLISH),
      canReview: permissions.includes(ADMIN_PERMISSION.REVIEW),
      canRollout: permissions.includes(ADMIN_PERMISSION.ROLLOUT),
      canRollback: permissions.includes(ADMIN_PERMISSION.ROLLBACK),
    },
  };
});

app.get('/api/admin/content/releases/lookup', {
  config: { rateLimit: { max: 120, timeWindow: '1 hour' } },
}, async (request, reply) => {
  reply.header('Cache-Control', 'private, no-store');
  const authError = await adminAuthorizationError(request, ADMIN_PERMISSION.READ);
  if (authError) return reply.code(authError.status).send({ error: authError.error });
  const input = z.object({
    contentVersion: z.string().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  }).strict().safeParse(request.query);
  if (!input.success) return sendValidationError(reply, input);
  const result = await pool.query(
    'SELECT content_version AS "contentVersion", manifest_hash AS "manifestHash" FROM content_releases WHERE content_version = $1',
    [input.data.contentVersion],
  );
  return { release: result.rows[0] ?? null };
});

app.post('/api/admin/content/review', {
  config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const authError = await adminAuthorizationError(request, ADMIN_PERMISSION.REVIEW);
  if (authError) return reply.code(authError.status).send({ error: authError.error });
  const input = reviewContentSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(721903115)');
    const targetResult = await client.query(
      'SELECT content_version, status, submitted_by_key_id FROM content_releases WHERE content_version = $1 FOR UPDATE',
      [input.data.contentVersion],
    );
    if (!targetResult.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'content_release_not_found' });
    }
    const target = targetResult.rows[0];
    if (target.status !== 'in_review') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'content_release_not_in_review' });
    }
    if (target.submitted_by_key_id && target.submitted_by_key_id === request.adminPrincipal.keyId) {
      await client.query('ROLLBACK');
      return reply.code(403).send({ error: 'content_self_review_forbidden' });
    }
    const status = input.data.decision === 'approve' ? 'approved' : 'rejected';
    const action = input.data.decision === 'approve' ? 'content_approved' : 'content_rejected';
    await client.query(
      'UPDATE content_releases SET status = $1, reviewed_by_role = $2, reviewed_by_key_id = $3, reviewed_at = now(), review_note = NULLIF($4, \'\') WHERE content_version = $5',
      [status, request.adminPrincipal.role, request.adminPrincipal.keyId, input.data.note, target.content_version],
    );
    await client.query(
      'INSERT INTO admin_audit_events (action, target_content_version, actor_role, actor_key_id) VALUES ($1, $2, $3, $4)',
      [action, target.content_version, request.adminPrincipal.role, request.adminPrincipal.keyId],
    );
    await client.query('COMMIT');
    return { contentVersion: target.content_version, status, reviewed: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/admin/content/rollout', {
  config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const authError = await adminAuthorizationError(request, ADMIN_PERMISSION.ROLLOUT);
  if (authError) return reply.code(authError.status).send({ error: authError.error });
  const input = rolloutContentSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(721903115)');
    const targetResult = await client.query(
      'SELECT content_version, status FROM content_releases WHERE content_version = $1 FOR UPDATE',
      [input.data.contentVersion],
    );
    if (!targetResult.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'content_release_not_found' });
    }
    const target = targetResult.rows[0];
    if (target.status === 'published' && input.data.rolloutPercent === 100) {
      await client.query('COMMIT');
      return { contentVersion: target.content_version, status: 'published', rolloutPercent: 100, alreadyActive: true };
    }
    if (target.status !== 'approved' && target.status !== 'gray') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'content_release_not_approved' });
    }
    const activeResult = await client.query(
      "SELECT content_version FROM content_releases WHERE status = 'published' FOR UPDATE",
    );
    const previousContentVersion = activeResult.rows[0]?.content_version ?? null;
    if (input.data.rolloutPercent === 0) {
      if (target.status === 'gray') {
        await client.query("UPDATE content_releases SET status = 'approved', rollout_percent = 0 WHERE content_version = $1", [target.content_version]);
        await client.query(
          "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_rollout_paused', $1, $2, $3, $4)",
          [target.content_version, previousContentVersion, request.adminPrincipal.role, request.adminPrincipal.keyId],
        );
      }
      await client.query('COMMIT');
      return { contentVersion: target.content_version, status: 'approved', rolloutPercent: 0, alreadyPaused: target.status !== 'gray' };
    }

    const pausedGray = await client.query(
      "UPDATE content_releases SET status = 'approved', rollout_percent = 0 WHERE status = 'gray' AND content_version <> $1 RETURNING content_version",
      [target.content_version],
    );
    if (pausedGray.rowCount) {
      await client.query(
        "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_rollout_paused', $1, $2, $3, $4)",
        [pausedGray.rows[0].content_version, previousContentVersion, request.adminPrincipal.role, request.adminPrincipal.keyId],
      );
    }
    if (input.data.rolloutPercent < 100) {
      await client.query(
        "UPDATE content_releases SET status = 'gray', rollout_percent = $1 WHERE content_version = $2",
        [input.data.rolloutPercent, target.content_version],
      );
      await client.query(
        "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_rollout', $1, $2, $3, $4)",
        [target.content_version, previousContentVersion, request.adminPrincipal.role, request.adminPrincipal.keyId],
      );
      await client.query('COMMIT');
      return { contentVersion: target.content_version, status: 'gray', rolloutPercent: input.data.rolloutPercent, previousContentVersion };
    }

    await client.query("UPDATE content_releases SET status = 'retired', rollout_percent = 0 WHERE status = 'published'");
    await client.query(
      "UPDATE content_releases SET status = 'published', rollout_percent = 100, published_at = now() WHERE content_version = $1",
      [target.content_version],
    );
    await client.query(
      "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_published', $1, $2, $3, $4)",
      [target.content_version, previousContentVersion, request.adminPrincipal.role, request.adminPrincipal.keyId],
    );
    await client.query('COMMIT');
    return { contentVersion: target.content_version, status: 'published', rolloutPercent: 100, previousContentVersion };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/admin/content/rollback', {
  config: { rateLimit: { max: 12, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const authError = await adminAuthorizationError(request, ADMIN_PERMISSION.ROLLBACK);
  if (authError) return reply.code(authError.status).send({ error: authError.error });
  const input = rollbackContentSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(721903115)');
    const targetResult = await client.query(
      'SELECT content_version, status, manifest_json FROM content_releases WHERE content_version = $1 FOR UPDATE',
      [input.data.contentVersion],
    );
    if (!targetResult.rowCount) {
      await client.query('ROLLBACK');
      return reply.code(404).send({ error: 'content_release_not_found' });
    }
    const target = targetResult.rows[0];
    if (target.status !== 'retired' && target.status !== 'published') {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: target.status === 'gray' ? 'content_rollout_must_be_paused' : 'content_release_not_rollbackable' });
    }
    const manifest = target.manifest_json;
    if (!manifest || !Array.isArray(manifest.worlds) || !manifest.worlds.length) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'content_release_manifest_invalid' });
    }
    const documents = await client.query(
      'SELECT world_id, content_sha256 FROM content_world_documents WHERE content_version = $1',
      [input.data.contentVersion],
    );
    if (documents.rowCount !== manifest.worlds.length || manifest.worlds.some((world) =>
      !documents.rows.some((document) => document.world_id === world.id && document.content_sha256 === String(world.sha256).toLowerCase()))) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'content_release_documents_incomplete' });
    }
    const assets = await client.query(
      'SELECT asset_id, asset_path, content_sha256 FROM content_assets WHERE content_version = $1',
      [input.data.contentVersion],
    );
    if (assets.rowCount !== manifest.assets.length || manifest.assets.some((asset) =>
      !assets.rows.some((saved) => saved.asset_id === asset.id && saved.asset_path === asset.path && saved.content_sha256 === String(asset.sha256).toLowerCase()))) {
      await client.query('ROLLBACK');
      return reply.code(409).send({ error: 'content_release_assets_incomplete' });
    }
    const activeResult = await client.query(
      "SELECT content_version FROM content_releases WHERE status = 'published' FOR UPDATE",
    );
    const previousContentVersion = activeResult.rows[0]?.content_version ?? null;
    const activeGray = await client.query("SELECT content_version FROM content_releases WHERE status = 'gray' FOR UPDATE");
    const pausedGrayVersion = activeGray.rows[0]?.content_version ?? null;
    if (pausedGrayVersion) {
      await client.query("UPDATE content_releases SET status = 'approved', rollout_percent = 0 WHERE content_version = $1", [pausedGrayVersion]);
      await client.query(
        "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_rollout_paused', $1, $2, $3, $4)",
        [pausedGrayVersion, previousContentVersion, request.adminPrincipal.role, request.adminPrincipal.keyId],
      );
    }
    if (target.status === 'published') {
      await client.query('COMMIT');
      return { contentVersion: target.content_version, previousContentVersion, alreadyActive: true, pausedGrayVersion };
    }
    await client.query("UPDATE content_releases SET status = 'retired', rollout_percent = 0 WHERE status = 'published'");
    await client.query(
      "UPDATE content_releases SET status = 'published', rollout_percent = 100, published_at = now() WHERE content_version = $1",
      [target.content_version],
    );
    await client.query(
      "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_rollback', $1, $2, $3, $4)",
      [target.content_version, previousContentVersion, request.adminPrincipal.role, request.adminPrincipal.keyId],
    );
    await client.query('COMMIT');
    return { contentVersion: target.content_version, previousContentVersion, rolledBack: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});
app.post('/api/admin/content/publish', {
  bodyLimit: 120_000_000,
  onRequest: async (request, reply) => {
    const authError = await adminAuthorizationError(request, ADMIN_PERMISSION.PUBLISH);
    if (authError) return reply.code(authError.status).send({ error: authError.error });
  },
  config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
}, async (request, reply) => {
  const input = publishContentSchema.safeParse(request.body);
  if (!input.success) return sendValidationError(reply, input);
  if (Buffer.byteLength(JSON.stringify(input.data.manifest), 'utf8') > 4_000_000) return reply.code(413).send({ error: 'content_manifest_too_large' });
  const parsed = contentManifestSchema.safeParse(input.data.manifest);
  if (!parsed.success) return sendValidationError(reply, parsed);
  const manifest = parsed.data;
  const manifestHash = sha256(JSON.stringify(manifest));
  if (input.data.worldDocuments.length !== manifest.worlds.length) return reply.code(400).send({ error: 'content_documents_mismatch' });

  const worldsById = new Map(manifest.worlds.map((world) => [world.id, world]));
  const receivedIds = new Set();
  const parsedDocuments = [];
  let totalDocumentBytes = 0;
  for (const candidate of input.data.worldDocuments) {
    if (receivedIds.has(candidate.id)) return reply.code(400).send({ error: 'duplicate_content_document' });
    receivedIds.add(candidate.id);
    const world = worldsById.get(candidate.id);
    if (!world) return reply.code(400).send({ error: 'content_document_not_in_manifest' });
    const bytes = Buffer.from(candidate.contentBase64, 'base64');
    if (bytes.toString('base64') !== candidate.contentBase64) return reply.code(400).send({ error: 'invalid_content_document_encoding' });
    if (bytes.length > 512_000) return reply.code(413).send({ error: 'content_document_too_large' });
    totalDocumentBytes += bytes.length;
    if (totalDocumentBytes > 8_000_000) return reply.code(413).send({ error: 'content_documents_too_large' });
    const contentHash = sha256(bytes);
    if (contentHash !== world.sha256.toLowerCase()) return reply.code(400).send({ error: 'content_document_hash_mismatch' });
    let document;
    try {
      document = JSON.parse(bytes.toString('utf8'));
    } catch {
      return reply.code(400).send({ error: 'invalid_content_document_json' });
    }
    const validated = parseWorldDocument(world.type, world.id, document);
    if (!validated.success) return sendValidationError(reply, validated);
    parsedDocuments.push({ id: world.id, contentHash, document: validated.data });
  }
  if (receivedIds.size !== worldsById.size) return reply.code(400).send({ error: 'content_documents_mismatch' });

  if (input.data.assets.length !== manifest.assets.length) return reply.code(400).send({ error: 'content_assets_mismatch' });
  const assetsById = new Map(manifest.assets.map((asset) => [asset.id, asset]));
  const receivedAssetIds = new Set();
  const parsedAssets = [];
  let totalAssetBytes = 0;
  for (const candidate of input.data.assets) {
    if (receivedAssetIds.has(candidate.id)) return reply.code(400).send({ error: 'duplicate_content_asset' });
    receivedAssetIds.add(candidate.id);
    const asset = assetsById.get(candidate.id);
    if (!asset) return reply.code(400).send({ error: 'content_asset_not_in_manifest' });
    const bytes = Buffer.from(candidate.contentBase64, 'base64');
    if (bytes.toString('base64') !== candidate.contentBase64) return reply.code(400).send({ error: 'invalid_content_asset_encoding' });
    if (bytes.length > 16_777_216) return reply.code(413).send({ error: 'content_asset_too_large' });
    totalAssetBytes += bytes.length;
    if (totalAssetBytes > 67_108_864) return reply.code(413).send({ error: 'content_assets_too_large' });
    const contentHash = sha256(bytes);
    if (contentHash !== asset.sha256.toLowerCase()) return reply.code(400).send({ error: 'content_asset_hash_mismatch' });
    if (asset.kind === 'model' && asset.path.toLowerCase().endsWith('.glb')) {
      const inspection = inspectGlbAsset(bytes);
      if (!inspection.valid) return reply.code(400).send({ error: 'invalid_glb_content_asset', details: inspection.errors.slice(0, 8) });
    }
    parsedAssets.push({ id: asset.id, path: asset.path, contentHash, contentType: contentAssetType(asset.path), bytes });
  }
  if (receivedAssetIds.size !== assetsById.size) return reply.code(400).send({ error: 'content_assets_mismatch' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(721903115)');
    const current = await client.query('SELECT manifest_hash, published_at, status FROM content_releases WHERE content_version = $1', [manifest.contentVersion]);
    if (current.rowCount) {
      if (current.rows[0].manifest_hash !== manifestHash) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'content_version_conflict' });
      }
      const savedDocuments = await client.query(
        'SELECT world_id, content_sha256 FROM content_world_documents WHERE content_version = $1',
        [manifest.contentVersion],
      );
      const savedAssets = await client.query(
        'SELECT asset_id, asset_path, content_sha256 FROM content_assets WHERE content_version = $1',
        [manifest.contentVersion],
      );
      let documentsAdded = false;
      let assetsAdded = false;
      if (savedDocuments.rowCount === 0) {
        for (const document of parsedDocuments) {
          await client.query(
            'INSERT INTO content_world_documents (content_version, world_id, content_sha256, document_json) VALUES ($1, $2, $3, $4::jsonb)',
            [manifest.contentVersion, document.id, document.contentHash, JSON.stringify(document.document)],
          );
        }
        documentsAdded = true;
      }
      if (savedDocuments.rowCount > 0 && (savedDocuments.rowCount !== parsedDocuments.length || parsedDocuments.some((document) =>
        !savedDocuments.rows.some((saved) => saved.world_id === document.id && saved.content_sha256 === document.contentHash)))) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'content_documents_conflict' });
      }
      if (savedAssets.rowCount === 0) {
        for (const asset of parsedAssets) {
          await client.query(
            'INSERT INTO content_assets (content_version, asset_id, asset_path, content_sha256, content_type, byte_length, asset_bytes) VALUES ($1, $2, $3, $4, $5, $6, $7)',
            [manifest.contentVersion, asset.id, asset.path, asset.contentHash, asset.contentType, asset.bytes.length, asset.bytes],
          );
        }
        assetsAdded = parsedAssets.length > 0;
      } else if (savedAssets.rowCount !== parsedAssets.length || parsedAssets.some((asset) =>
        !savedAssets.rows.some((saved) => saved.asset_id === asset.id && saved.asset_path === asset.path && saved.content_sha256 === asset.contentHash))) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: 'content_assets_conflict' });
      }
      await client.query('COMMIT');
      return {
        contentVersion: manifest.contentVersion,
        manifestHash,
        status: current.rows[0].status,
        publishedAt: current.rows[0].published_at,
        alreadySubmitted: true,
        alreadyPublished: current.rows[0].status === 'published',
        documentsAdded,
        assetsAdded,
      };
    }
    const previousRelease = await client.query("SELECT content_version FROM content_releases WHERE status = 'published' FOR UPDATE");
    await client.query(
      "INSERT INTO admin_audit_events (action, target_content_version, previous_content_version, actor_role, actor_key_id) VALUES ('content_submitted', $1, $2, $3, $4)",
      [manifest.contentVersion, previousRelease.rows[0]?.content_version ?? null, request.adminPrincipal.role, request.adminPrincipal.keyId],
    );
    const inserted = await client.query(
      "INSERT INTO content_releases (content_version, manifest_hash, manifest_json, status, submitted_by_role, submitted_by_key_id) VALUES ($1, $2, $3::jsonb, 'in_review', $4, $5) RETURNING created_at",
      [manifest.contentVersion, manifestHash, JSON.stringify(manifest), request.adminPrincipal.role, request.adminPrincipal.keyId],
    );
    for (const document of parsedDocuments) {
      await client.query(
        'INSERT INTO content_world_documents (content_version, world_id, content_sha256, document_json) VALUES ($1, $2, $3, $4::jsonb)',
        [manifest.contentVersion, document.id, document.contentHash, JSON.stringify(document.document)],
      );
    }
    for (const asset of parsedAssets) {
      await client.query(
        'INSERT INTO content_assets (content_version, asset_id, asset_path, content_sha256, content_type, byte_length, asset_bytes) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [manifest.contentVersion, asset.id, asset.path, asset.contentHash, asset.contentType, asset.bytes.length, asset.bytes],
      );
    }
    await client.query('COMMIT');
    return { contentVersion: manifest.contentVersion, manifestHash, status: 'in_review', submittedForReview: true, createdAt: inserted.rows[0].created_at, assetCount: parsedAssets.length };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
});
app.get('/api/matches/:matchId/replay', async (request, reply) => {
  const matchId = z.string().uuid().safeParse(request.params.matchId);
  if (!matchId.success) return reply.code(400).send({ error: 'invalid_match_id' });
  const result = await pool.query(
    "SELECT id, mode, rules_version, content_version, seed, initial_state_json, result_json, created_at, finished_at FROM matches WHERE id = $1 AND status = 'completed'",
    [matchId.data],
  );
  if (!result.rowCount || !result.rows[0].result_json) return reply.code(404).send({ error: 'replay_not_found' });
  const match = result.rows[0];
  if (match.mode === 'multiplayer') {
    if (!(await verifyPersistedMultiplayerReplay(match))) return reply.code(409).send({ error: 'replay_verification_failed' });
    return createReplayApiResponse(match, {
      id: match.id,
      mode: match.mode,
      rulesVersion: match.rules_version,
      contentVersion: match.content_version,
      seed: match.seed,
      result_json: match.result_json,
      createdAt: match.created_at,
      finishedAt: match.finished_at,
    }, { valid: true });
  }
  if (match.mode === 'build') {
    const data = match.result_json;
    const challengeId = data?.challengeId;
    const rulesCatalogVersion = match.rules_version === 'pcw-build-v41' ? 41
      : match.rules_version === 'pcw-build-v40' ? 40
      : match.rules_version === 'pcw-build-v39' ? 39
      : match.rules_version === 'pcw-build-v38' ? 38
      : match.rules_version === 'pcw-build-v37' ? 37
      : match.rules_version === 'pcw-build-v36' ? 36
      : match.rules_version === 'pcw-build-v35' ? 35
      : match.rules_version === 'pcw-build-v34' ? 34
      : match.rules_version === 'pcw-build-v1' ? 1
      : match.rules_version === 'pcw-build-v2' ? 2
        : match.rules_version === 'pcw-build-v3' ? 3
          : match.rules_version === 'pcw-build-v4' ? 4
            : match.rules_version === 'pcw-build-v5' ? 5
            : match.rules_version === 'pcw-build-v6' ? 6
              : match.rules_version === 'pcw-build-v7' ? 7
                : match.rules_version === 'pcw-build-v8' ? 8
                  : match.rules_version === 'pcw-build-v9' ? 9
                    : match.rules_version === 'pcw-build-v10' ? 10
                      : match.rules_version === 'pcw-build-v11' ? 11
                        : match.rules_version === 'pcw-build-v12' ? 12
                          : match.rules_version === 'pcw-build-v13' ? 13
                            : match.rules_version === 'pcw-build-v14' ? 14
                              : match.rules_version === 'pcw-build-v15' ? 15
                                : match.rules_version === 'pcw-build-v16' ? 16
                                  : match.rules_version === 'pcw-build-v17' ? 17
                                    : match.rules_version === 'pcw-build-v18' ? 18
                                      : match.rules_version === 'pcw-build-v19' ? 19 : null;
    const hardwareCatalogVersion = data?.hardwareCatalogVersion ?? rulesCatalogVersion;
    const catalogVersionMatchesRules = rulesCatalogVersion === 19
      ? isHardwareCatalogVersion(hardwareCatalogVersion) && hardwareCatalogVersion >= 19 && hardwareCatalogVersion < 34
      : hardwareCatalogVersion === rulesCatalogVersion;
    const rejectBuildReplay = () => reply.code(409).send({ error: 'replay_verification_failed' });
    const storedChallenge = match.initial_state_json?.challenge;
    const parsedChallenge = buildChallengeWorldDocumentSchema.safeParse({
      schemaVersion: 1,
      worldId: typeof challengeId === 'string' ? challengeId.toLowerCase() : '',
      challenge: storedChallenge,
    });
    if (data?.mode !== 'build' || data?.verified !== true || !rulesCatalogVersion ||
        !isHardwareCatalogVersion(hardwareCatalogVersion) || !catalogVersionMatchesRules || match.content_version !== data.contentVersion ||
        match.initial_state_json?.challengeId !== challengeId || !parsedChallenge.success ||
        !data.selection || !data.evaluation || typeof data.replayHash !== 'string') {
      return rejectBuildReplay();
    }
    const selection = selectBuildParts(parsedChallenge.data.challenge, data.selection);
    const challengeCategories = getBuildCategories(parsedChallenge.data.challenge);
    if (challengeCategories.some(({ id }) => typeof selection[id] !== 'string' || !getBuildHardwarePart(id, selection[id], hardwareCatalogVersion))) {
      return rejectBuildReplay();
    }
    const laptopBuildEvaluation = parsedChallenge.data.challenge.deviceFormFactor === 'laptop';
    const orderedEvaluation = {
      performanceScore: data.evaluation.performanceScore,
      stabilityScore: data.evaluation.stabilityScore,
      efficiencyScore: data.evaluation.efficiencyScore,
      estimatedSystemPowerW: data.evaluation.estimatedSystemPowerW,
      powerHeadroomW: data.evaluation.powerHeadroomW,
      usableMemoryGb: data.evaluation.usableMemoryGb,
      ...(hardwareCatalogVersion >= 17 && parsedChallenge.data.challenge.minimumMemoryBandwidthGBs !== undefined && data.evaluation.memoryBandwidthGBs !== undefined ? { memoryBandwidthGBs: data.evaluation.memoryBandwidthGBs } : {}),
      ...(!laptopBuildEvaluation && data.evaluation.caseAirflowCfm !== undefined ? { caseAirflowCfm: data.evaluation.caseAirflowCfm } : {}),
      ...(!laptopBuildEvaluation && data.evaluation.powerCableIntegrityPercent !== undefined ? { powerCableIntegrityPercent: data.evaluation.powerCableIntegrityPercent } : {}),
      ...(!laptopBuildEvaluation && data.evaluation.storageControllerTemperatureC !== undefined ? { storageControllerTemperatureC: data.evaluation.storageControllerTemperatureC } : {}),
      ...(!laptopBuildEvaluation && data.evaluation.storageThermalThrottlePercent !== undefined ? { storageThermalThrottlePercent: data.evaluation.storageThermalThrottlePercent } : {}),
      ...(!laptopBuildEvaluation && data.evaluation.storageHeatsinkEfficiencyPercent !== undefined ? { storageHeatsinkEfficiencyPercent: data.evaluation.storageHeatsinkEfficiencyPercent } : {}),
      ...(!laptopBuildEvaluation && data.evaluation.storageThermallyLimitedReadMbps !== undefined ? { storageThermallyLimitedReadMbps: data.evaluation.storageThermallyLimitedReadMbps } : {}),
      ...(data.evaluation.displayWidthPx !== undefined ? { displayWidthPx: data.evaluation.displayWidthPx } : {}),
      ...(data.evaluation.displayHeightPx !== undefined ? { displayHeightPx: data.evaluation.displayHeightPx } : {}),
      ...(data.evaluation.displayRefreshHz !== undefined ? { displayRefreshHz: data.evaluation.displayRefreshHz } : {}),
      ...(data.evaluation.motherboardVrmTemperatureC !== undefined ? { motherboardVrmTemperatureC: data.evaluation.motherboardVrmTemperatureC } : {}),
      ...(data.evaluation.motherboardVrmPowerLimitPercent !== undefined ? { motherboardVrmPowerLimitPercent: data.evaluation.motherboardVrmPowerLimitPercent } : {}),
      ...(data.evaluation.motherboardVrmCoolingEfficiencyPercent !== undefined ? { motherboardVrmCoolingEfficiencyPercent: data.evaluation.motherboardVrmCoolingEfficiencyPercent } : {}),
      ...(data.evaluation.effectiveCpuTier !== undefined ? { effectiveCpuTier: data.evaluation.effectiveCpuTier } : {}),
      ...(data.evaluation.networkThroughputMbps !== undefined ? { networkThroughputMbps: data.evaluation.networkThroughputMbps } : {}),
      ...(data.evaluation.networkLatencyMs !== undefined ? { networkLatencyMs: data.evaluation.networkLatencyMs } : {}),
      ...(data.evaluation.networkPacketLossPercent !== undefined ? { networkPacketLossPercent: data.evaluation.networkPacketLossPercent } : {}),
      passed: data.evaluation.passed,
      score: data.evaluation.score,
      issues: data.evaluation.issues,
      insights: data.evaluation.insights,
      platformMemoryLimitGb: data.evaluation.platformMemoryLimitGb,
      memoryChannelsSupported: data.evaluation.memoryChannelsSupported,
      activeMemoryChannels: data.evaluation.activeMemoryChannels,
      memorySlotsUsed: data.evaluation.memorySlotsUsed,
      memorySlotsTotal: data.evaluation.memorySlotsTotal,
      ...(data.evaluation.batteryRuntimeMinutes !== undefined ? { batteryRuntimeMinutes: data.evaluation.batteryRuntimeMinutes } : {}),
      ...(data.evaluation.adapterHeadroomW !== undefined ? { adapterHeadroomW: data.evaluation.adapterHeadroomW } : {}),
      ...(laptopBuildEvaluation && data.evaluation.caseAirflowCfm !== undefined ? { caseAirflowCfm: data.evaluation.caseAirflowCfm } : {}),
      ...(laptopBuildEvaluation && data.evaluation.powerCableIntegrityPercent !== undefined ? { powerCableIntegrityPercent: data.evaluation.powerCableIntegrityPercent } : {}),
    };
    const canonicalReplay = {
      mode: 'build',
      verified: true,
      challengeId,
      contentVersion: data.contentVersion,
      ...(data.hardwareCatalogVersion !== undefined ? { hardwareCatalogVersion } : {}),
      selection,
      evaluation: orderedEvaluation,
    };
    if (!sameJson(data, { ...canonicalReplay, replayHash: data.replayHash }) ||
        data.replayHash !== sha256(JSON.stringify(canonicalReplay))) {
      return rejectBuildReplay();
    }
    const replayEvaluation = evaluateBuild(selection, parsedChallenge.data.challenge, hardwareCatalogVersion);
    if (!replayEvaluation.passed || !sameJson(replayEvaluation, data.evaluation)) {
      return rejectBuildReplay();
    }
    const commands = await pool.query(
      'SELECT sequence, tick, accepted, command_json FROM match_commands WHERE match_id = $1 ORDER BY sequence',
      [match.id],
    );
    const expectedCommand = { type: 'submit-build', ...canonicalReplay, replayHash: data.replayHash };
    if (commands.rowCount !== 1 || commands.rows[0].sequence !== 0 || commands.rows[0].tick !== 0 ||
        !commands.rows[0].accepted || !sameJson(commands.rows[0].command_json, expectedCommand)) {
      return rejectBuildReplay();
    }
    const replay = {
        id: match.id,
        mode: 'build',
        rulesVersion: match.rules_version,
        contentVersion: match.content_version,
        challengeId,
        challenge: parsedChallenge.data.challenge,
        hardwareCatalogVersion,
        selection,
        evaluation: replayEvaluation,
        score: replayEvaluation.score,
        createdAt: match.created_at,
        finishedAt: match.finished_at,
      };
    return createReplayApiResponse(match, replay, { valid: true, score: replayEvaluation.score, hardwareCatalogVersion });
  }
  if (match.mode === 'precision') {
    const data = match.result_json;
    const meta = data.challenge;
    if (data.verified !== true || match.rules_version !== PRECISION_RULES_VERSION ||
        data.rulesVersion !== match.rules_version || data.contentVersion !== match.content_version ||
        !meta || typeof meta.seasonSlug !== 'string' ||
        typeof meta.dateKey !== 'string' || typeof data.prediction !== 'string' || !Array.isArray(data.actions) ||
        !Number.isSafeInteger(data.finalTick)) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const challenge = await restoreRankedPrecisionChallenge(match, meta);
    if (!challenge || challenge.scenarioId !== data.scenarioId || challenge.targetPercent !== data.targetPercent ||
        data.actionHash !== sha256(stableJson({ actions: data.actions, prediction: data.prediction, finalTick: data.finalTick }))) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const persistedCommands = await pool.query(
      'SELECT sequence, tick, command_json FROM match_commands WHERE match_id = $1 ORDER BY sequence',
      [match.id],
    );
    if (persistedCommands.rowCount !== data.actions.length || persistedCommands.rows.some((row, index) =>
        row.sequence !== index || row.tick !== data.actions[index].atTick || !sameJson(row.command_json, data.actions[index]))) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const verification = verifyPrecisionRun({ challenge, actions: data.actions, prediction: data.prediction, finalTick: data.finalTick });
    if (!verification.valid || verification.passed !== data.passed || verification.score !== data.score ||
        verification.grade !== data.grade || verification.finalTick !== data.finalTick ||
        !sameSimulationFingerprint(verification.finalFingerprint, data.finalFingerprint)) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const replay = {
        id: match.id,
        mode: match.mode,
        rulesVersion: match.rules_version,
        contentVersion: match.content_version,
        seed: match.seed,
        scenarioId: data.scenarioId,
        ...(challenge.scenarioSnapshot ? { scenarioSnapshot: challenge.scenarioSnapshot } : {}),
        targetPercent: data.targetPercent,
        prediction: data.prediction,
        passed: data.passed,
        score: data.score,
        grade: data.grade,
        improvement: data.improvement,
        finalTick: data.finalTick,
        actions: data.actions,
        createdAt: match.created_at,
        finishedAt: match.finished_at,
      };
    return createReplayApiResponse(match, replay, {
        valid: true,
        passed: verification.passed,
        score: verification.score,
        finalTick: verification.finalTick,
        finalFingerprint: verification.finalFingerprint,
      });
  }
  if (match.mode === 'tower-defense') {
    const data = match.result_json;
    const storedReplay = data?.replay;
    const normalizedReplay = normalizeTowerDefenseReplay(storedReplay);
    const storedRelease = await storedRankedDefenseRelease(match);
    if (data?.verified !== true || match.rules_version !== TOWER_DEFENSE_RULES_VERSION ||
        data.rulesVersion !== match.rules_version || data.contentVersion !== match.content_version ||
        storedRelease === null || !data.challenge ||
        typeof data.challenge.seasonSlug !== 'string' || typeof data.challenge.dateKey !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data.challenge.dateKey) || data.seed !== Number(match.seed) ||
        !normalizedReplay || !sameJson(storedReplay, normalizedReplay) ||
        data.actionHash !== sha256(stableJson(normalizedReplay)) ||
        !sameJson(normalizedReplay.release ?? null, storedRelease ?? null)) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const verification = replayTowerDefense(normalizedReplay);
    if (!verification.accepted || !verification.matchesFinalState || !verification.state.finished ||
        verification.state.won !== data.won || verification.state.score !== data.score ||
        !sameJson(towerDefenseStateFingerprint(verification.state), data.finalFingerprint)) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const persistedCommands = await pool.query(
      'SELECT sequence, tick, command_json FROM match_commands WHERE match_id = $1 ORDER BY sequence',
      [match.id],
    );
    if (persistedCommands.rowCount !== normalizedReplay.commands.length || persistedCommands.rows.some((row, index) =>
        row.sequence !== index || row.tick !== index || !sameJson(row.command_json, normalizedReplay.commands[index]))) {
      return reply.code(409).send({ error: 'replay_verification_failed' });
    }
    const replay = {
        id: match.id, mode: match.mode, rulesVersion: match.rules_version, contentVersion: match.content_version,
        seed: Number(match.seed), dateKey: data.challenge.dateKey, won: verification.state.won, score: verification.state.score,
        commands: normalizedReplay.commands, finalFingerprint: towerDefenseStateFingerprint(verification.state),
        ...(storedRelease ? { release: storedRelease } : {}),
        createdAt: match.created_at, finishedAt: match.finished_at,
      };
    return createReplayApiResponse(match, replay, { valid: true, won: verification.state.won, score: verification.state.score, finalFingerprint: towerDefenseStateFingerprint(verification.state) });
  }
  if (match.mode !== 'adventure' || match.result_json.verified !== true ||
      match.rules_version !== 'pc-world-adventure-1' ||
      match.result_json.rulesVersion !== match.rules_version ||
      match.result_json.contentVersion !== match.content_version ||
      !match.result_json.challenge || !Array.isArray(match.result_json.actions)) {
    return reply.code(409).send({ error: 'replay_verification_failed' });
  }
  const normalizeJson = (value) => Array.isArray(value) ? value.map(normalizeJson) :
    value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalizeJson(value[key])])) : value;
  const sameAdventureJson = (left, right) => JSON.stringify(normalizeJson(left)) === JSON.stringify(normalizeJson(right));
  const storedChallenge = match.result_json.challenge;
  const worldId = match.result_json.worldId;
  const pinnedSimulationVersion = match.initial_state_json?.rulesVersion;
  const missionSnapshot = match.content_version === BUILTIN_ADVENTURE_CONTENT_VERSION
    ? storedChallenge.mission
    : await archivedAdventureMission(match.content_version, worldId, pinnedSimulationVersion);
  if (!missionSnapshot) return reply.code(409).send({ error: 'replay_verification_failed' });
  let canonicalChallenge;
  try {
    canonicalChallenge = createAdventureChallenge(worldId, Number(match.seed), missionSnapshot);
  } catch {
    return reply.code(409).send({ error: 'replay_verification_failed' });
  }
  const canonicalBaseState = createAdventureReplayBaseState(canonicalChallenge.seed, pinnedSimulationVersion);
  if (!canonicalBaseState || storedChallenge.worldId !== worldId || storedChallenge.seed !== canonicalChallenge.seed ||
      storedChallenge.mission?.world !== storedChallenge.worldId ||
      !sameAdventureJson(storedChallenge.mission, canonicalChallenge.mission) ||
      (storedChallenge.contentVersion !== undefined && storedChallenge.contentVersion !== match.content_version) ||
      !sameAdventureJson(match.initial_state_json, canonicalBaseState)) {
    return reply.code(409).send({ error: 'replay_verification_failed' });
  }
  const persistedCommands = await pool.query(
    'SELECT sequence, tick, command_json FROM match_commands WHERE match_id = $1 ORDER BY sequence',
    [match.id],
  );
  if (persistedCommands.rowCount !== match.result_json.actions.length || persistedCommands.rows.some((row, index) =>
      row.sequence !== index || row.tick !== match.result_json.actions[index].atTick ||
      !sameAdventureJson(row.command_json, match.result_json.actions[index]))) {
    return reply.code(409).send({ error: 'replay_verification_failed' });
  }
  const replayCheck = verifyAdventureActionLog({
    baseState: match.initial_state_json,
    mission: match.result_json.challenge.mission,
    actions: match.result_json.actions,
  });
  const sameFingerprint = (left, right) => {
    try {
      return sameAdventureJson(JSON.parse(left), JSON.parse(right));
    } catch { return false; }
  };
  if (!replayCheck.valid || replayCheck.missionId !== match.result_json.worldId ||
      replayCheck.score !== match.result_json.score || replayCheck.approach !== match.result_json.approach ||
      replayCheck.finalTick !== match.result_json.finalTick ||
      !sameFingerprint(replayCheck.finalFingerprint, match.result_json.finalFingerprint)) {
    return reply.code(409).send({ error: 'replay_verification_failed' });
  }
  const replay = {
      id: match.id,
      mode: match.mode,
      rulesVersion: match.rules_version,
      contentVersion: match.content_version,
      seed: match.seed,
      worldId: match.result_json.worldId,
      mission: storedChallenge.mission,
      score: match.result_json.score,
      approach: match.result_json.approach,
      finalTick: match.result_json.finalTick,
      scans: match.result_json.scans,
      wrongPredictions: match.result_json.wrongPredictions,
      observations: match.result_json.observations,
      actions: match.result_json.actions,
      createdAt: match.created_at,
      finishedAt: match.finished_at,
    };
  return createReplayApiResponse(match, replay, { valid: true, score: replayCheck.score, finalTick: replayCheck.finalTick, finalFingerprint: replayCheck.finalFingerprint });
});

app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error }, 'request failed');
  if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: 'request_failed' });
  return reply.code(500).send({ error: 'internal_error' });
});

await runMigrations();
const port = Number(process.env.PORT ?? 3000);
await app.listen({ host: '0.0.0.0', port });
app.log.info({ port }, 'PC WORLD API listening');

async function shutdown() {
  await app.close();
  await pool.end();
}
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
