CREATE TABLE product_content (
  variant_id TEXT PRIMARY KEY REFERENCES sellable_variants(id),
  details TEXT NOT NULL CHECK (json_valid(details)),
  updated_at INTEGER NOT NULL
) STRICT;
