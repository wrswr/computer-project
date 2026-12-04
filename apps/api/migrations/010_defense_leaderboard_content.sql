ALTER TABLE leaderboard_entries
  ADD COLUMN content_version TEXT NOT NULL DEFAULT '';

UPDATE leaderboard_entries AS entry
SET content_version = COALESCE(
  (SELECT match.content_version FROM matches AS match WHERE match.id = entry.verified_match_id),
  'tower-defense-v1'
)
WHERE entry.mode = 'tower-defense';

ALTER TABLE leaderboard_entries
  DROP CONSTRAINT leaderboard_entries_pkey,
  ADD PRIMARY KEY (season_id, user_id, mode, content_version);

CREATE INDEX leaderboard_mode_content_score_idx
  ON leaderboard_entries (mode, content_version, season_id, best_score DESC, achieved_at ASC);
