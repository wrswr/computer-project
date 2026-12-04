CREATE TABLE IF NOT EXISTS content_assets (
  content_version TEXT NOT NULL REFERENCES content_releases(content_version) ON DELETE CASCADE,
  asset_id TEXT NOT NULL CHECK (asset_id ~ '^[a-z0-9][a-z0-9._-]{1,63}$'),
  asset_path TEXT NOT NULL CHECK (length(asset_path) BETWEEN 1 AND 240),
  content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  content_type TEXT NOT NULL CHECK (length(content_type) BETWEEN 1 AND 127),
  byte_length INTEGER NOT NULL CHECK (byte_length BETWEEN 1 AND 16777216),
  asset_bytes BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (content_version, asset_id),
  UNIQUE (content_version, asset_path),
  CHECK (octet_length(asset_bytes) = byte_length)
);

