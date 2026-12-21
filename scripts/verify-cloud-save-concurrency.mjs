import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const apiOrigin = process.env.PCWORLD_API_ORIGIN ?? 'http://127.0.0.1:3000';
const email = `pcw-cloud-race-${randomUUID()}@example.test`;
const password = 'cloud-race-test-password-2026';
const nickname = '并发云档验收';
let account;
let primaryError;
const checks = [];

async function request(route, { method = 'GET', cookie = '', context = '', body } = {}) {
  return fetch(apiOrigin + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...(context ? { 'x-pcw-account-context': context } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10_000),
  });
}

async function writeCloudSave(progress, revision) {
  return request('/api/cloud-save', {
    method: 'PUT',
    cookie: account.cookie,
    context: account.userId,
    body: {
      schemaVersion: 26,
      contentVersion: 'pc-world-content-v1',
      simulationVersion: 'pc-world-simulation-v2',
      revision,
      payload: progress,
    },
  });
}

async function readCloudSave() {
  const response = await request('/api/cloud-save', { cookie: account.cookie, context: account.userId });
  if (!response.ok) throw new Error(`Cloud save read failed (${response.status}): ${await response.text()}`);
  return (await response.json()).save;
}

try {
  const health = await fetch(apiOrigin + '/api/health', { signal: AbortSignal.timeout(5_000) });
  if (!health.ok) throw new Error(`API health check failed at ${apiOrigin}: ${health.status}`);

  const registration = await request('/api/auth/register', {
    method: 'POST',
    body: { email, password, nickname },
  });
  const registered = await registration.json().catch(() => ({}));
  if (registration.status !== 201 || !registered.user?.id) {
    throw new Error(`Could not create a temporary cloud-race account (${registration.status}): ${JSON.stringify(registered)}`);
  }
  const cookies = registration.headers.getSetCookie?.() ?? [registration.headers.get('set-cookie') ?? ''];
  const session = cookies.join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/);
  if (!session) throw new Error('Temporary registration did not return a session cookie.');
  account = { userId: registered.user.id, cookie: `pcw_session=${session[1]}` };
  checks.push('a unique temporary account can access its own cloud save');

  const initial = { fixture: 'cloud-cas-race', source: 'initial-device', counter: 0,
    completionCounts: { 'adventure-tactical:cpu:steady': 1, 'adventure-tactical:cpu:tempo': 1 } };
  const initialWrite = await writeCloudSave(initial, 0);
  if (initialWrite.status !== 200) throw new Error(`Initial cloud write failed (${initialWrite.status}): ${await initialWrite.text()}`);
  const firstSaved = await readCloudSave();
  const initialPayload = firstSaved.payload_json ?? firstSaved.payloadJson;
  if (firstSaved.revision !== 1 || !isDeepStrictEqual(initialPayload, initial)) {
    throw new Error(`Initial cloud write did not produce revision 1 with its exact payload: ${JSON.stringify(firstSaved)}`);
  }
  checks.push('the first device establishes cloud revision 1');
  checks.push('tactical awards survive the cloud payload round trip');

  const deviceA = { fixture: 'cloud-cas-race', source: 'device-A', counter: 1 };
  const deviceB = { fixture: 'cloud-cas-race', source: 'device-B', counter: 1 };
  const [responseA, responseB] = await Promise.all([
    writeCloudSave(deviceA, firstSaved.revision),
    writeCloudSave(deviceB, firstSaved.revision),
  ]);
  const [resultA, resultB] = await Promise.all([responseA.json(), responseB.json()]);
  const statuses = [responseA.status, responseB.status].sort((a, b) => a - b);
  if (statuses[0] !== 200 || statuses[1] !== 409) {
    throw new Error(`Two simultaneous writes against revision 1 must yield one 200 and one 409; got ${responseA.status}/${responseB.status}: ${JSON.stringify([resultA, resultB])}`);
  }
  const winningPayload = responseA.status === 200 ? deviceA : deviceB;
  const losingResponse = responseA.status === 409 ? resultA : resultB;
  if (losingResponse.error !== 'cloud_save_conflict' || losingResponse.current?.revision !== 2) {
    throw new Error(`The losing device did not receive the authoritative latest revision: ${JSON.stringify(losingResponse)}`);
  }
  const afterRace = await readCloudSave();
  const racePayload = afterRace.payload_json ?? afterRace.payloadJson;
  if (afterRace.revision !== 2 || !isDeepStrictEqual(racePayload, winningPayload)) {
    throw new Error(`The stored save is not the single winning write: ${JSON.stringify(afterRace)}`);
  }
  checks.push('two simultaneous writes at revision 1 serialize to one winner and one 409 with revision 2');

  const staleRetry = await writeCloudSave(responseA.status === 409 ? deviceA : deviceB, 1);
  const staleBody = await staleRetry.json();
  const afterStaleRetry = await readCloudSave();
  if (staleRetry.status !== 409 || staleBody.error !== 'cloud_save_conflict' || staleBody.current?.revision !== 2 ||
      afterStaleRetry.revision !== 2 || !isDeepStrictEqual(afterStaleRetry.payload_json ?? afterStaleRetry.payloadJson, winningPayload)) {
    throw new Error('Retrying the stale losing copy changed or obscured the winning revision.');
  }
  checks.push('a stale retry remains a conflict and cannot overwrite the winning device state');

  console.log(JSON.stringify({ status: 'passed', checks, race: { deviceA: responseA.status, deviceB: responseB.status, finalRevision: afterStaleRetry.revision, winner: winningPayload.source } }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  if (account?.userId) {
    if (!/^[0-9a-f-]{36}$/i.test(account.userId)) {
      primaryError ??= new Error('Temporary account ID failed validation; refusing database cleanup.');
    } else {
      try {
        execFileSync('docker', [
          'compose', 'exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'pcworld', '-d', 'pcworld',
          '-c', `DELETE FROM users WHERE id = '${account.userId}'`,
        ], { stdio: 'ignore' });
        console.log('Temporary cloud-race account deleted.');
      } catch (error) {
        primaryError ??= new Error(`Cloud-race account cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}

if (primaryError) throw primaryError;
