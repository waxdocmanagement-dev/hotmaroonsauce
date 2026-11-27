CREATE TABLE sellable_variants (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  available_quantity INTEGER NOT NULL CHECK (available_quantity >= 0),
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE bundle_components (
  bundle_id TEXT NOT NULL REFERENCES sellable_variants(id),
  component_id TEXT NOT NULL REFERENCES sellable_variants(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  CHECK (bundle_id <> component_id),
  PRIMARY KEY (bundle_id, component_id)
) STRICT;
