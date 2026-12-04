ALTER TABLE matches
  DROP CONSTRAINT IF EXISTS matches_mode_check;
ALTER TABLE matches
  ADD CONSTRAINT matches_mode_check
  CHECK (mode IN ('precision', 'build', 'tower-defense', 'multiplayer', 'adventure'));

ALTER TABLE leaderboard_entries
  DROP CONSTRAINT IF EXISTS leaderboard_entries_mode_check;
ALTER TABLE leaderboard_entries
  ADD CONSTRAINT leaderboard_entries_mode_check
  CHECK (mode IN ('precision', 'build', 'tower-defense', 'multiplayer', 'adventure'));
