CREATE TABLE IF NOT EXISTS build_leaderboard_entries (
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL CHECK (challenge_id ~ '^BUILD-[A-Z0-9]+-[0-9]{3}$'),
  content_version TEXT NOT NULL,
  best_score NUMERIC(7,2) NOT NULL CHECK (best_score BETWEEN 0 AND 100),
  verified_match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  achieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (season_id, user_id, challenge_id, content_version)
);

CREATE INDEX IF NOT EXISTS build_leaderboard_challenge_score_idx
  ON build_leaderboard_entries (challenge_id, content_version, season_id, best_score DESC, achieved_at ASC);
