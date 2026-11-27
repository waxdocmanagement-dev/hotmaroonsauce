ALTER TABLE orders ADD COLUMN provider_payment_intent TEXT;

CREATE TABLE refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT UNIQUE NOT NULL REFERENCES orders(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  status TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;
