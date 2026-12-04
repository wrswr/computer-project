CREATE TABLE IF NOT EXISTS account_action_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verification', 'password_reset')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS account_action_tokens_user_purpose_idx
  ON account_action_tokens(user_id, purpose, created_at DESC);
CREATE INDEX IF NOT EXISTS account_action_tokens_expiry_idx
  ON account_action_tokens(expires_at);
