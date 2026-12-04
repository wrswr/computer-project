ALTER TABLE content_releases DROP CONSTRAINT content_releases_status_check;
ALTER TABLE content_releases ADD CONSTRAINT content_releases_status_check
  CHECK (status IN ('draft', 'in_review', 'approved', 'gray', 'published', 'retired', 'rejected'));

ALTER TABLE content_releases
  ADD COLUMN submitted_by_role TEXT,
  ADD COLUMN submitted_by_key_id TEXT,
  ADD COLUMN reviewed_by_role TEXT,
  ADD COLUMN reviewed_by_key_id TEXT,
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN review_note TEXT,
  ADD COLUMN rollout_percent SMALLINT NOT NULL DEFAULT 0;

UPDATE content_releases SET rollout_percent = 100 WHERE status = 'published';

ALTER TABLE content_releases
  ADD CONSTRAINT content_releases_submitted_by_role_check
    CHECK (submitted_by_role IS NULL OR submitted_by_role IN ('owner', 'content_publisher')),
  ADD CONSTRAINT content_releases_submitted_by_key_check
    CHECK (submitted_by_key_id IS NULL OR submitted_by_key_id ~ '^[a-f0-9]{16}$'),
  ADD CONSTRAINT content_releases_reviewed_by_role_check
    CHECK (reviewed_by_role IS NULL OR reviewed_by_role IN ('owner', 'content_reviewer')),
  ADD CONSTRAINT content_releases_reviewed_by_key_check
    CHECK (reviewed_by_key_id IS NULL OR reviewed_by_key_id ~ '^[a-f0-9]{16}$'),
  ADD CONSTRAINT content_releases_review_note_size_check
    CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  ADD CONSTRAINT content_releases_rollout_percent_check
    CHECK (rollout_percent BETWEEN 0 AND 100),
  ADD CONSTRAINT content_releases_rollout_state_check
    CHECK (
      (status = 'gray' AND rollout_percent BETWEEN 1 AND 99)
      OR (status = 'published' AND rollout_percent = 100)
      OR (status IN ('draft', 'in_review', 'approved', 'retired', 'rejected') AND rollout_percent = 0)
    );

CREATE INDEX content_releases_review_queue_idx
  ON content_releases(created_at ASC) WHERE status = 'in_review';
CREATE UNIQUE INDEX content_releases_one_gray_idx
  ON content_releases(status) WHERE status = 'gray';

ALTER TABLE admin_audit_events DROP CONSTRAINT admin_audit_events_action_check;
ALTER TABLE admin_audit_events ADD CONSTRAINT admin_audit_events_action_check
  CHECK (action IN (
    'content_submitted', 'content_approved', 'content_rejected',
    'content_rollout', 'content_rollout_paused', 'content_published', 'content_rollback'
  ));
