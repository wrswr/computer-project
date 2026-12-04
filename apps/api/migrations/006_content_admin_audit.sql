CREATE TABLE IF NOT EXISTS admin_audit_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action TEXT NOT NULL CHECK (action IN ('content_published', 'content_rollback')),
  target_content_version TEXT NOT NULL,
  previous_content_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_events_created_idx ON admin_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_events_content_idx ON admin_audit_events(target_content_version, created_at DESC);