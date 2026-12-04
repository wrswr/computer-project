ALTER TABLE admin_audit_events
  ADD COLUMN IF NOT EXISTS actor_role TEXT NOT NULL DEFAULT 'legacy_unknown'
    CHECK (actor_role IN ('owner', 'content_reviewer', 'content_publisher', 'release_manager', 'legacy_unknown')),
  ADD COLUMN IF NOT EXISTS actor_key_id TEXT
    CHECK (actor_key_id IS NULL OR actor_key_id ~ '^[a-f0-9]{16}$');
