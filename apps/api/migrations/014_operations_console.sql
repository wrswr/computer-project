CREATE TABLE IF NOT EXISTS ops_audit_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action TEXT NOT NULL CHECK (action IN ('season_created', 'season_activated', 'season_closed')),
  target_type TEXT NOT NULL CHECK (target_type = 'season'),
  target_id TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('owner', 'operations_manager')),
  actor_key_id TEXT NOT NULL CHECK (actor_key_id ~ '^[a-f0-9]{16}$'),
  detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ops_audit_events_created_idx ON ops_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS ops_audit_events_target_idx ON ops_audit_events(target_type, target_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_ops_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'operations audit events are append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ops_audit_events_immutable ON ops_audit_events;
CREATE TRIGGER ops_audit_events_immutable
  BEFORE UPDATE OR DELETE ON ops_audit_events
  FOR EACH ROW EXECUTE FUNCTION prevent_ops_audit_mutation();

REVOKE UPDATE, DELETE ON ops_audit_events FROM PUBLIC;
