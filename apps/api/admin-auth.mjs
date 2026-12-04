import { createHash, timingSafeEqual } from 'node:crypto';

export const ADMIN_PERMISSION = Object.freeze({
  READ: 'content:read',
  PUBLISH: 'content:publish',
  REVIEW: 'content:review',
  ROLLOUT: 'content:rollout',
  ROLLBACK: 'content:rollback',
  OPS_READ: 'operations:read',
  SEASON_MANAGE: 'season:manage',
  ADMIN_CREDENTIAL_MANAGE: 'admin_credentials:manage',
  ACCOUNT_AUDIT: 'accounts:audit',
});

const rolePermissions = Object.freeze({
  owner: [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.PUBLISH, ADMIN_PERMISSION.REVIEW, ADMIN_PERMISSION.ROLLOUT, ADMIN_PERMISSION.ROLLBACK, ADMIN_PERMISSION.OPS_READ, ADMIN_PERMISSION.SEASON_MANAGE, ADMIN_PERMISSION.ADMIN_CREDENTIAL_MANAGE, ADMIN_PERMISSION.ACCOUNT_AUDIT],
  content_reviewer: [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.REVIEW],
  content_publisher: [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.PUBLISH],
  release_manager: [ADMIN_PERMISSION.READ, ADMIN_PERMISSION.ROLLOUT, ADMIN_PERMISSION.ROLLBACK],
  operations_viewer: [ADMIN_PERMISSION.OPS_READ],
  operations_manager: [ADMIN_PERMISSION.OPS_READ, ADMIN_PERMISSION.SEASON_MANAGE],
});

export function permissionsForAdminRole(role) {
  const permissions = rolePermissions[role];
  return permissions ? [...permissions] : null;
}

const credentialEnvironment = [
  ['ADMIN_API_TOKEN', 'owner'],
  ['CONTENT_READ_TOKEN', 'content_reviewer'],
  ['CONTENT_PUBLISH_TOKEN', 'content_publisher'],
  ['CONTENT_ROLLBACK_TOKEN', 'release_manager'],
  ['OPS_READ_TOKEN', 'operations_viewer'],
  ['OPS_MANAGE_TOKEN', 'operations_manager'],
];

export function authorizeAdminRequest(authorization, env = process.env) {
  const configured = credentialEnvironment
    .map(([environmentName, role]) => ({ environmentName, role, token: env[environmentName] ?? '' }))
    .filter((credential) => credential.token.length > 0);

  if (configured.length === 0) {
    return { ok: false, status: 503, error: 'content_publishing_not_configured' };
  }
  if (configured.some(({ token }) => token.length < 32) || new Set(configured.map(({ token }) => token)).size !== configured.length) {
    return { ok: false, status: 503, error: 'content_admin_configuration_invalid' };
  }

  const presentedToken = typeof authorization === 'string' && authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : '';
  const presented = Buffer.from(presentedToken);
  let matched = null;
  for (const credential of configured) {
    const expected = Buffer.from(credential.token);
    if (presented.length === expected.length && timingSafeEqual(presented, expected)) matched = credential;
  }
  if (!matched) return { ok: false, status: 401, error: 'unauthorized' };

  return {
    ok: true,
    role: matched.role,
    keyId: createHash('sha256').update(matched.token).digest('hex').slice(0, 16),
    permissions: permissionsForAdminRole(matched.role),
  };
}
