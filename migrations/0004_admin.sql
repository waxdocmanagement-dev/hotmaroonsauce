CREATE TABLE admin_audit_logs (
  id INTEGER PRIMARY KEY,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  occurred_at INTEGER NOT NULL
) STRICT;
