CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired')),
  created_at INTEGER NOT NULL,
  merchandise_minor INTEGER NOT NULL CHECK (merchandise_minor >= 0),
  shipping_minor INTEGER NOT NULL CHECK (shipping_minor >= 0),
  order_lines TEXT NOT NULL CHECK (json_valid(order_lines)),
  stock_requirements TEXT NOT NULL CHECK (json_valid(stock_requirements)),
  checkout_form TEXT NOT NULL,
  provider_session TEXT UNIQUE,
  payment_total_minor INTEGER
) STRICT;

CREATE TRIGGER reserve_order_stock BEFORE INSERT ON orders
WHEN NOT EXISTS (SELECT 1 FROM orders WHERE id = NEW.id)
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.stock_requirements) demand
    LEFT JOIN sellable_variants v ON v.id = demand.key
    WHERE v.id IS NULL OR v.active <> 1 OR v.available_quantity < demand.value
  ) THEN RAISE(ABORT, 'Insufficient inventory') END;
  UPDATE sellable_variants
    SET available_quantity = available_quantity - json_extract(NEW.stock_requirements, '$.' || id)
    WHERE id IN (SELECT key FROM json_each(NEW.stock_requirements));
END;

CREATE TRIGGER release_expired_order_stock AFTER UPDATE OF status ON orders
WHEN OLD.status = 'pending' AND NEW.status = 'expired'
BEGIN
  UPDATE sellable_variants
    SET available_quantity = available_quantity + json_extract(OLD.stock_requirements, '$.' || id)
    WHERE id IN (SELECT key FROM json_each(OLD.stock_requirements));
END;

CREATE TABLE payment_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  processed_at INTEGER NOT NULL
) STRICT;
