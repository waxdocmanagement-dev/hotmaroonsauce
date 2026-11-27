-- Local Wrangler preview only. These are fabricated stock counts and test SKUs.
INSERT INTO sellable_variants (id,sku,price_minor,available_quantity,active) VALUES
  ('the-geechee-hot','TEST-GH',1199,100,1),
  ('the-geechee-mild','TEST-GM',1199,100,1),
  ('the-carib-hot','TEST-CH',1199,100,1),
  ('the-carib-mild','TEST-CM',1199,100,1),
  ('quilombo-hot','TEST-QH',1199,100,1),
  ('quilombo-mild','TEST-QM',1199,100,1),
  ('all-three-hot','TEST-3H',2599,0,1),
  ('all-three-mild','TEST-3M',2599,0,1),
  ('all-six','TEST-6',4599,0,1)
ON CONFLICT(id) DO NOTHING;

INSERT INTO bundle_components
SELECT 'all-three-hot', id, 1 FROM sellable_variants
WHERE id IN ('the-geechee-hot','the-carib-hot','quilombo-hot')
ON CONFLICT DO NOTHING;

INSERT INTO bundle_components
SELECT 'all-three-mild', id, 1 FROM sellable_variants
WHERE id IN ('the-geechee-mild','the-carib-mild','quilombo-mild')
ON CONFLICT DO NOTHING;

INSERT INTO bundle_components
SELECT 'all-six', id, 1 FROM sellable_variants
WHERE id IN ('the-geechee-hot','the-geechee-mild','the-carib-hot','the-carib-mild','quilombo-hot','quilombo-mild')
ON CONFLICT DO NOTHING;
