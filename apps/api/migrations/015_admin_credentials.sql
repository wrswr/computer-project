CREATE TABLE IF NOT EXISTS admin_credentials (
  id TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f-]{36}$'),
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  key_id TEXT NOT NULL UNIQUE CHECK (key_id ~ '^[a-f0-9]{16}$'),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 2 AND 64),
  role TEXT NOT NULL CHECK (role IN ('content_reviewer', 'content_publisher', 'release_manager', 'operations_viewer', 'operations_manager')),
  issued_by_key_id TEXT NOT NULL CHECK (issued_by_key_id ~ '^[a-f0-9]{16}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS admin_credentials_active_idx
  ON admin_credentials(expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE OR REPLACE FUNCTION prevent_admin_credential_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'admin credentials cannot be deleted';
  END IF;
  IF OLD.revoked_at IS NOT NULL
     OR NEW.revoked_at IS NULL
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
     OR NEW.key_id IS DISTINCT FROM OLD.key_id
     OR NEW.label IS DISTINCT FROM OLD.label
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.issued_by_key_id IS DISTINCT FROM OLD.issued_by_key_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'admin credentials are immutable except for one-time revocation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS admin_credentials_immutable ON admin_credentials;
CREATE TRIGGER admin_credentials_immutable
  BEFORE UPDATE OR DELETE ON admin_credentials
  FOR EACH ROW EXECUTE FUNCTION prevent_admin_credential_mutation();

REVOKE UPDATE, DELETE ON admin_credentials FROM PUBLIC;

ALTER TABLE ops_audit_events DROP CONSTRAINT IF EXISTS ops_audit_events_action_check;
ALTER TABLE ops_audit_events
  ADD CONSTRAINT ops_audit_events_action_check
  CHECK (action IN ('season_created', 'season_activated', 'season_closed', 'admin_credential_issued', 'admin_credential_revoked'));

ALTER TABLE ops_audit_events DROP CONSTRAINT IF EXISTS ops_audit_events_target_type_check;
ALTER TABLE ops_audit_events
  ADD CONSTRAINT ops_audit_events_target_type_check
  CHECK (target_type IN ('season', 'admin_credential'));
