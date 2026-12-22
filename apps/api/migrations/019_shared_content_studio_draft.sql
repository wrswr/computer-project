CREATE TABLE shared_content_studio_draft (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
