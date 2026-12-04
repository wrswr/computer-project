CREATE INDEX IF NOT EXISTS users_status_created_idx ON users(status, created_at DESC);

ALTER TABLE ops_audit_events DROP CONSTRAINT IF EXISTS ops_audit_events_action_check;
ALTER TABLE ops_audit_events
  ADD CONSTRAINT ops_audit_events_action_check
  CHECK (action IN (
    'season_created', 'season_activated', 'season_closed',
    'admin_credential_issued', 'admin_credential_revoked',
    'account_suspended', 'account_reactivated'
  ));

ALTER TABLE ops_audit_events DROP CONSTRAINT IF EXISTS ops_audit_events_target_type_check;
ALTER TABLE ops_audit_events
  ADD CONSTRAINT ops_audit_events_target_type_check
  CHECK (target_type IN ('season', 'admin_credential', 'account'));
