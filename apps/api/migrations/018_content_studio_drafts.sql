CREATE TABLE content_studio_drafts (
  owner_key_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
