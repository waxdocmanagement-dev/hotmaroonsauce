CREATE TABLE demo_orders (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0)
) STRICT;
