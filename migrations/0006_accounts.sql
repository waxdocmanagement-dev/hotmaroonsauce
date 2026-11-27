CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE login_tokens (
  digest TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX login_tokens_expiry ON login_tokens(expires_at);

CREATE TABLE customer_sessions (
  digest TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX customer_sessions_expiry ON customer_sessions(expires_at);

CREATE TABLE saved_addresses (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  details TEXT NOT NULL CHECK (json_valid(details))
) STRICT;
CREATE INDEX addresses_customer ON saved_addresses(customer_id);

CREATE TABLE wishlist_items (
  customer_id TEXT NOT NULL REFERENCES customers(id),
  product_id TEXT NOT NULL,
  PRIMARY KEY (customer_id, product_id)
) STRICT;

ALTER TABLE orders ADD COLUMN customer_id TEXT REFERENCES customers(id);
CREATE INDEX orders_customer ON orders(customer_id, created_at);
