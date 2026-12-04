ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS room_code TEXT,
  ADD COLUMN IF NOT EXISTS room_state_json JSONB,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS matches_room_code_uq
  ON matches(room_code) WHERE room_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS matches_room_expiry_idx
  ON matches(expires_at) WHERE status = 'waiting';

CREATE TABLE IF NOT EXISTS audience_votes (
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  round_index SMALLINT NOT NULL CHECK (round_index BETWEEN 0 AND 19),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  side SMALLINT NOT NULL CHECK (side IN (1, 2)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, round_index, user_id)
);
CREATE INDEX IF NOT EXISTS audience_votes_round_idx
  ON audience_votes(match_id, round_index, side);
