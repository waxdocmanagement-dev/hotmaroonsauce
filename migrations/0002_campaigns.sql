CREATE TABLE campaigns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  announcement TEXT NOT NULL DEFAULT '' CHECK (length(announcement) <= 180),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
) STRICT;

CREATE TABLE discounts (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  code TEXT UNIQUE CHECK (code IS NULL OR code = upper(code)),
  kind TEXT NOT NULL CHECK (kind IN ('percent', 'fixed', 'free_shipping')),
  amount INTEGER NOT NULL CHECK (
    (kind = 'percent' AND amount BETWEEN 1 AND 10000) OR
    (kind = 'fixed' AND amount BETWEEN 1 AND 100000000) OR
    (kind = 'free_shipping' AND amount = 0)
  ),
  minimum_minor INTEGER NOT NULL DEFAULT 0 CHECK (minimum_minor >= 0),
  stackable INTEGER NOT NULL DEFAULT 0 CHECK (stackable IN (0, 1))
) STRICT;

CREATE TABLE discount_targets (
  discount_id TEXT NOT NULL REFERENCES discounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('product', 'collection')),
  target TEXT NOT NULL,
  PRIMARY KEY (discount_id, kind, target)
) STRICT;

CREATE INDEX campaigns_schedule ON campaigns(enabled, starts_at, ends_at);
CREATE INDEX discounts_campaign ON discounts(campaign_id);
