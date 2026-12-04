import { createHash, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import pg from 'pg';

const apiUrl = process.env.PCW_TEST_API_URL ?? 'http://127.0.0.1:3000';
const ownerToken = process.env.PCW_TEST_ADMIN_TOKEN ?? process.env.ADMIN_API_TOKEN;
if (!ownerToken || ownerToken.length < 32) throw new Error('Set PCW_TEST_ADMIN_TOKEN to an isolated test owner token.');
const database = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const checks = [];
let issuedCredential = null;
let supportAccountId = null;

async function request(path, { method = 'GET', token, body, cookie } = {}) {
  const authToken = token === undefined ? (cookie ? null : ownerToken) : token;
  return fetch(apiUrl + path, {
    method,
    headers: {
      ...(authToken ? { authorization: 'Bearer ' + authToken } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(8_000),
  });
}

async function expectStatus(response, expected, label) {
  const payload = await response.json().catch(() => ({}));
  if (response.status !== expected) {
    throw new Error(label + ': expected ' + expected + ', received ' + response.status + ': ' + JSON.stringify(payload));
  }
  checks.push({ step: label, status: response.status });
  return payload;
}

async function expectDatabaseMutationRejected(sql, params, label, expectedError) {
  let rejected = false;
  try {
    await database.query(sql, params);
  } catch (error) {
    if (!String(error.message).includes(expectedError)) throw error;
    rejected = true;
  }
  if (!rejected) throw new Error(label + ': database accepted a forbidden mutation');
  checks.push({ step: label, status: 'rejected' });
}

try {
  const ownerAccess = await expectStatus(await request('/api/admin/ops/access'), 200, 'owner can inspect operations scope');
  if (!ownerAccess.canManageCredentials || !ownerAccess.canManageAccounts || ownerAccess.role !== 'owner') throw new Error('owner must have credential management and account audit capabilities');

  await expectStatus(await request('/api/admin/ops/credentials', { token: 'invalid-short-token' }), 401, 'invalid credential is rejected');
  await expectStatus(await request('/api/admin/ops/credentials', { method: 'POST', body: { label: 'Too long', role: 'operations_viewer', expiresInDays: 91 } }), 400, 'credential lifetime cannot exceed 90 days');
  await expectStatus(await request('/api/admin/ops/credentials', { method: 'POST', body: { label: 'Root grant', role: 'owner', expiresInDays: 30 } }), 400, 'owner role cannot be issued dynamically');

  const created = await expectStatus(await request('/api/admin/ops/credentials', {
    method: 'POST',
    body: { label: 'E2E operations manager ' + randomUUID().slice(0, 8), role: 'operations_manager', expiresInDays: 7 },
  }), 201, 'owner issues a scoped seven-day manager credential');
  issuedCredential = created.credential;
  if (!issuedCredential?.id || !issuedCredential?.key_id || !issuedCredential?.token?.startsWith('pcwo_')) {
    throw new Error('issued credential must return a one-time secret and public identifiers');
  }

  const listed = await expectStatus(await request('/api/admin/ops/credentials'), 200, 'owner can list credential metadata');
  const listedCredential = listed.credentials.find((credential) => credential.id === issuedCredential.id);
  if (!listedCredential || Object.hasOwn(listedCredential, 'token') || Object.hasOwn(listedCredential, 'token_hash')) {
    throw new Error('credential list must never reveal the token or its hash');
  }

  const managerAccess = await expectStatus(await request('/api/admin/ops/access', { token: issuedCredential.token }), 200, 'dynamic token authenticates with its assigned role');
  if (managerAccess.role !== 'operations_manager' || !managerAccess.canManageSeasons || managerAccess.canManageCredentials || managerAccess.canManageAccounts) {
    throw new Error('manager token must have season management only');
  }
  await expectStatus(await request('/api/admin/ops/seasons', { token: issuedCredential.token }), 200, 'manager can read operations data');
  await expectStatus(await request('/api/admin/ops/credentials', { token: issuedCredential.token }), 403, 'manager cannot list credentials');
  await expectStatus(await request('/api/admin/ops/credentials', { method: 'POST', token: issuedCredential.token, body: { label: 'Escalation attempt', role: 'operations_viewer', expiresInDays: 7 } }), 403, 'manager cannot issue credentials');
  await expectStatus(await request('/api/admin/content/releases', { token: issuedCredential.token }), 403, 'manager cannot access content administration');
  await expectStatus(await request('/api/admin/ops/accounts?q=player', { token: issuedCredential.token }), 403, 'manager cannot view accounts');
  await expectStatus(await request('/api/admin/ops/accounts/00000000-0000-4000-8000-000000000000', {
    method: 'PATCH',
    token: issuedCredential.token,
    body: { status: 'suspended', reason: 'test operation denied' },
  }), 403, 'manager cannot suspend accounts');

  await expectStatus(await request('/api/admin/ops/credentials/' + encodeURIComponent(issuedCredential.id), { method: 'DELETE' }), 200, 'owner revokes a dynamic credential');
  await expectStatus(await request('/api/admin/ops/access', { token: issuedCredential.token }), 401, 'revoked credential is denied on the next request');
  await expectStatus(await request('/api/admin/ops/credentials/' + encodeURIComponent(issuedCredential.id), { method: 'DELETE' }), 409, 'repeat revocation is rejected');

  const audit = await expectStatus(await request('/api/admin/ops/audit?limit=100'), 200, 'owner can read credential lifecycle audit');
  const credentialAudit = audit.events.filter((event) => event.target_id === issuedCredential.id);
  if (!credentialAudit.some((event) => event.action === 'admin_credential_issued') || !credentialAudit.some((event) => event.action === 'admin_credential_revoked')) {
    throw new Error('credential issuance and revocation must both be audited');
  }

  const storedCredential = await database.query('SELECT token_hash, revoked_at FROM admin_credentials WHERE id = $1', [issuedCredential.id]);
  const expectedHash = createHash('sha256').update(issuedCredential.token).digest('hex');
  if (storedCredential.rowCount !== 1 || storedCredential.rows[0].token_hash !== expectedHash || storedCredential.rows[0].revoked_at === null) {
    throw new Error('database must retain only the expected one-way token hash and revocation time');
  }
  checks.push({ step: 'database stores only the one-way token hash', status: 'verified' });
  await expectDatabaseMutationRejected('UPDATE admin_credentials SET label = $2 WHERE id = $1', [issuedCredential.id, 'tampered'], 'credential role metadata cannot be edited', 'immutable');
  await expectDatabaseMutationRejected('DELETE FROM admin_credentials WHERE id = $1', [issuedCredential.id], 'credential history cannot be deleted', 'cannot be deleted');
  await expectDatabaseMutationRejected('UPDATE ops_audit_events SET detail_json = $2::jsonb WHERE target_id = $1', [issuedCredential.id, '{}'], 'credential audit cannot be edited', 'append-only');
  await expectDatabaseMutationRejected('DELETE FROM ops_audit_events WHERE target_id = $1', [issuedCredential.id], 'credential audit cannot be deleted', 'append-only');

  const supportPassword = 'E2E-only-passphrase-2026';
  const supportEmail = 'ops-e2e-' + randomUUID() + '@example.test';
  const supportNickname = 'OpsQA' + randomUUID().slice(0, 6);
  supportAccountId = randomUUID();
  const passwordSalt = randomBytes(16);
  const passwordHash = 'scrypt$' + passwordSalt.toString('hex') + '$' + scryptSync(supportPassword, passwordSalt, 64).toString('hex');
  const sessionToken = randomBytes(32).toString('base64url');
  const sessionHash = createHash('sha256').update(sessionToken).digest('hex');
  await database.query(
    'INSERT INTO users (id, email, password_hash, email_verified_at) VALUES ($1, $2, $3, now())',
    [supportAccountId, supportEmail, passwordHash],
  );
  await database.query('INSERT INTO player_profiles (user_id, nickname) VALUES ($1, $2)', [supportAccountId, supportNickname]);
  await database.query(
    "INSERT INTO cloud_saves (user_id, schema_version, content_version, simulation_version, payload_json, revision) VALUES ($1, 18, 'e2e', 'e2e', '{}'::jsonb, 2)",
    [supportAccountId],
  );
  await database.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
    [sessionHash, supportAccountId],
  );
  const activeMatch = await database.query(
    "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json) VALUES ('multiplayer', 'running', 'e2e-rules', 'e2e-content', 123, '{}'::jsonb, '{}'::jsonb) RETURNING id",
  );
  const matchId = activeMatch.rows[0].id;
  await database.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [matchId, supportAccountId]);
  await database.query(
    "INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, 0, $2, 0, '{\"type\":\"e2e\"}'::jsonb, true)",
    [matchId, supportAccountId],
  );
  await expectStatus(await request('/api/me', { token: sessionToken }), 200, 'active account session works before suspension');

  const lookup = await expectStatus(await request('/api/admin/ops/accounts?q=' + encodeURIComponent(supportEmail)), 200, 'owner can search for a player account');
  const visibleAccount = lookup.accounts.find((account) => account.id === supportAccountId);
  if (!visibleAccount || visibleAccount.email_hint === supportEmail || Object.hasOwn(visibleAccount, 'email') || Object.hasOwn(visibleAccount, 'password_hash') || Object.hasOwn(visibleAccount, 'payload_json')) {
    throw new Error('account support lookup must show only masked email and non-secret metadata');
  }
  if (!visibleAccount.email_hint.startsWith(supportEmail.slice(0, 1) + '***@')) throw new Error('account email must be masked');
  checks.push({ step: 'account lookup masks email and omits password/cloud payload', status: 'verified' });
  await expectStatus(await request('/api/admin/ops/accounts?q=x'), 400, 'account search requires at least two characters');

  const suspended = await expectStatus(await request('/api/admin/ops/accounts/' + supportAccountId, {
    method: 'PATCH',
    body: { status: 'suspended', reason: 'Verified abuse report' },
  }), 200, 'owner suspends an account with a recorded reason');
  if (suspended.account.status !== 'suspended' || suspended.revokedSessions !== 1 || suspended.voidedMatches !== 1) {
    throw new Error('suspension must revoke sessions and void every unfinished match');
  }
  await expectStatus(await request('/api/me', { token: sessionToken }), 401, 'suspended session is rejected immediately');
  await expectStatus(await request('/api/auth/login', { method: 'POST', body: { email: supportEmail, password: supportPassword } }), 401, 'suspended account cannot log in');
  const suspendedState = await database.query(
    `SELECT u.status,
       (SELECT count(*)::int FROM sessions s WHERE s.user_id = u.id) AS sessions,
       (SELECT revision FROM cloud_saves c WHERE c.user_id = u.id) AS cloud_revision,
       (SELECT status FROM matches WHERE id = $2) AS match_status,
       (SELECT result_json->>'reason' FROM matches WHERE id = $2) AS match_reason,
       (SELECT count(*)::int FROM match_commands WHERE match_id = $2) AS commands
     FROM users u WHERE u.id = $1`,
    [supportAccountId, matchId],
  );
  const suspendedRow = suspendedState.rows[0];
  if (suspendedRow.status !== 'suspended' || Number(suspendedRow.sessions) !== 0 || Number(suspendedRow.cloud_revision) !== 2 ||
      suspendedRow.match_status !== 'void' || suspendedRow.match_reason !== 'account-suspended' || Number(suspendedRow.commands) !== 0) {
    throw new Error('suspension must preserve cloud save data and void/clear unfinished match commands');
  }
  checks.push({ step: 'suspension preserves cloud save and closes unfinished match', status: 'verified' });

  await expectStatus(await request('/api/admin/ops/accounts/' + supportAccountId, {
    method: 'PATCH',
    body: { status: 'active', reason: 'Appeal reviewed and accepted' },
  }), 200, 'owner restores an account with a recorded reason');
  await expectStatus(await request('/api/me', { token: sessionToken }), 401, 'restored account must not regain revoked sessions');
  const restoredLoginResponse = await request('/api/auth/login', { method: 'POST', body: { email: supportEmail, password: supportPassword } });
  const restoredLogin = await expectStatus(restoredLoginResponse, 200, 'restored account can create a new session');
  const sessionCookie = (restoredLoginResponse.headers.get('set-cookie') ?? '').split(';')[0];
  if (!sessionCookie.startsWith('pcw_session=') || !restoredLogin.user?.id) throw new Error('restored account login must issue a fresh session');
  await expectStatus(await request('/api/me', { cookie: sessionCookie }), 200, 'new session works after account restoration');

  await database.query("UPDATE users SET status = 'deleted' WHERE id = $1", [supportAccountId]);
  await expectStatus(await request('/api/admin/ops/accounts/' + supportAccountId, {
    method: 'PATCH',
    body: { status: 'active', reason: 'Attempted deleted account restore' },
  }), 409, 'deleted account cannot be restored through operations');

  const accountAudit = await expectStatus(await request('/api/admin/ops/audit?limit=100'), 200, 'owner can read account support audit');
  const accountEvents = accountAudit.events.filter((event) => event.target_id === supportAccountId);
  const suspendedEvent = accountEvents.find((event) => event.action === 'account_suspended');
  const restoredEvent = accountEvents.find((event) => event.action === 'account_reactivated');
  if (!suspendedEvent || !restoredEvent || suspendedEvent.detail_json.reason !== 'Verified abuse report' || restoredEvent.detail_json.reason !== 'Appeal reviewed and accepted') {
    throw new Error('account status changes and operator reasons must be recorded in the append-only audit');
  }
  checks.push({ step: 'suspend and restore actions record reasons in audit', status: 'verified' });
  await expectDatabaseMutationRejected('UPDATE ops_audit_events SET detail_json = $2::jsonb WHERE target_id = $1', [supportAccountId, '{}'], 'account audit cannot be edited', 'append-only');
  await expectDatabaseMutationRejected('DELETE FROM ops_audit_events WHERE target_id = $1', [supportAccountId], 'account audit cannot be deleted', 'append-only');

  const auditViewer = await expectStatus(await request('/api/admin/ops/credentials', {
    method: 'POST',
    body: { label: 'E2E account audit viewer ' + randomUUID().slice(0, 8), role: 'operations_viewer', expiresInDays: 1 },
  }), 201, 'owner issues an audit viewer for account privacy check');
  const limitedAudit = await expectStatus(await request('/api/admin/ops/audit?limit=100', { token: auditViewer.credential.token }), 200, 'operations viewer can read general audit');
  const limitedAccountEvent = limitedAudit.events.find((event) => event.target_type === 'account' && event.target_id === '[restricted]');
  if (!limitedAccountEvent || limitedAccountEvent.detail_json?.reason || !limitedAccountEvent.detail_json?.restricted) {
    throw new Error('non-owner audit viewers must not see account identifiers or suspension reasons');
  }
  checks.push({ step: 'non-owner audit view redacts account targets and reasons', status: 'verified' });
  await expectStatus(await request('/api/admin/ops/credentials/' + encodeURIComponent(auditViewer.credential.id), { method: 'DELETE' }), 200, 'owner revokes temporary audit viewer');

  console.log(JSON.stringify({ status: 'passed', checks }));
} finally {
  if (issuedCredential?.id) {
    await request('/api/admin/ops/credentials/' + encodeURIComponent(issuedCredential.id), { method: 'DELETE' }).catch(() => undefined);
  }
  if (supportAccountId) await database.query('DELETE FROM users WHERE id = $1', [supportAccountId]).catch(() => undefined);
  await database.end();
}
