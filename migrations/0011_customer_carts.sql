CREATE TABLE customer_carts (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id),
  items TEXT NOT NULL CHECK (json_valid(items)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
) STRICT;
