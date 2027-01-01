-- Alex's requests from the suggestion box. status: new | done | declined; reply: what he's told.
CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  reply TEXT,
  answered_at INTEGER
);
CREATE INDEX IF NOT EXISTS suggestions_created ON suggestions (created_at);
