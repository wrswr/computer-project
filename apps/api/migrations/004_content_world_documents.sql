CREATE TABLE IF NOT EXISTS content_world_documents (
  content_version TEXT NOT NULL REFERENCES content_releases(content_version) ON DELETE CASCADE,
  world_id TEXT NOT NULL,
  content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  document_json JSONB NOT NULL CHECK (jsonb_typeof(document_json) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (content_version, world_id)
);
CREATE INDEX IF NOT EXISTS content_world_documents_world_idx ON content_world_documents(world_id, content_version);
