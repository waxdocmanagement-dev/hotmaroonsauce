CREATE TABLE shipments (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  status TEXT NOT NULL CHECK (status IN ('processing', 'shipped', 'delivered')),
  carrier TEXT,
  tracking_number TEXT,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE email_outbox (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  recipient TEXT NOT NULL,
  available_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER
) STRICT;
