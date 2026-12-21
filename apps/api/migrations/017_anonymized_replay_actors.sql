ALTER TABLE match_commands
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE match_commands
  DROP CONSTRAINT IF EXISTS match_commands_user_id_fkey;

ALTER TABLE match_commands
  ADD CONSTRAINT match_commands_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE audience_votes
  ADD COLUMN vote_id BIGINT GENERATED ALWAYS AS IDENTITY;

ALTER TABLE audience_votes
  DROP CONSTRAINT IF EXISTS audience_votes_pkey;

ALTER TABLE audience_votes
  ADD CONSTRAINT audience_votes_pkey PRIMARY KEY (vote_id);

ALTER TABLE audience_votes
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE audience_votes
  DROP CONSTRAINT IF EXISTS audience_votes_user_id_fkey;

ALTER TABLE audience_votes
  ADD CONSTRAINT audience_votes_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS audience_votes_match_round_user_uq
  ON audience_votes(match_id, round_index, user_id) WHERE user_id IS NOT NULL;
