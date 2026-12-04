import assert from 'node:assert/strict';
import { ADMIN_PERMISSION, authorizeAdminRequest, permissionsForAdminRole } from '../apps/api/admin-auth.mjs';

const owner = 'owner-secret-'.padEnd(40, 'x');
const reviewer = 'review-secret-'.padEnd(40, 'x');
const publisher = 'publish-secret-'.padEnd(40, 'x');
const rollback = 'rollback-secret-'.padEnd(40, 'x');
const env = {
  ADMIN_API_TOKEN: owner,
  CONTENT_READ_TOKEN: reviewer,
  CONTENT_PUBLISH_TOKEN: publisher,
  CONTENT_ROLLBACK_TOKEN: rollback,
};

assert.deepEqual(authorizeAdminRequest(undefined, {}).error, 'content_publishing_not_configured');
assert.equal(authorizeAdminRequest('Bearer ' + owner, env).role, 'owner');
assert.deepEqual(authorizeAdminRequest('Bearer ' + owner, env).permissions, [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.PUBLISH, ADMIN_PERMISSION.REVIEW, ADMIN_PERMISSION.ROLLOUT, ADMIN_PERMISSION.ROLLBACK, ADMIN_PERMISSION.OPS_READ, ADMIN_PERMISSION.SEASON_MANAGE, ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE, ADMIN_PERMISSION.ACCOUNT_AUDIT]);
assert.deepEqual(authorizeAdminRequest('Bearer ' + reviewer, env).permissions, [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.REVIEW]);
assert.equal(authorizeAdminRequest('Bearer ' + reviewer, env).permissions.includes(ADMIN_PERMISSION.ROLLOUT), false);
assert.deepEqual(authorizeAdminRequest('Bearer ' + publisher, env).permissions, [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.PUBLISH]);
assert.equal(authorizeAdminRequest('Bearer ' + publisher, env).permissions.includes(ADMIN_PERMISSION.REVIEW), false);
assert.equal(authorizeAdminRequest('Bearer ' + reviewer, env).permissions.includes(ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE), false);
assert.deepEqual(permissionsForAdminRole('operations_manager'), [ADMIN_PERMISSION.OPS_READ, ADMIN_PERMISSION.SEASON_MANAGE]);
assert.equal(permissionsForAdminRole('operations_manager').includes(ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE), false);
assert.deepEqual(authorizeAdminRequest('Bearer ' + rollback, env).permissions, [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.ROLLOUT, ADMIN_PERMISSION.ROLLBACK]);
assert.equal(authorizeAdminRequest('Bearer incorrect', env).status, 401);
assert.equal(authorizeAdminRequest(owner, env).status, 401);
assert.equal(authorizeAdminRequest('Bearer ' + owner, { ADMIN_API_TOKEN: 'short' }).error, 'content_admin_configuration_invalid');
assert.equal(authorizeAdminRequest('Bearer ' + owner, { ADMIN_API_TOKEN: owner, CONTENT_READ_TOKEN: owner }).error, 'content_admin_configuration_invalid');
assert.equal(authorizeAdminRequest('Bearer ' + owner, env).keyId.length, 16);

console.log(JSON.stringify({ passed: true, roles: 4, checks: 13 }));
