CREATE TABLE content_entries (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(body) <= 12000),
  updated_at INTEGER NOT NULL
) STRICT;
