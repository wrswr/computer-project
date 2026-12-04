UPDATE leaderboard_entries AS entry
SET content_version = COALESCE(
  (SELECT match.content_version FROM matches AS match WHERE match.id = entry.verified_match_id),
  'precision-arena-v1'
)
WHERE entry.mode = 'precision' AND entry.content_version = '';
