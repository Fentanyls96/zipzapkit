PRAGMA foreign_keys = ON;

CREATE TABLE checkouts (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  install_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE orders (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  checkout_id TEXT NOT NULL UNIQUE REFERENCES checkouts(id),
  customer_reference TEXT NOT NULL,
  license_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, order_id),
  UNIQUE (provider, event_id)
);
CREATE TABLE licenses (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  features TEXT NOT NULL CHECK (json_valid(features)),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  revoked_at INTEGER
);
CREATE TABLE bound_installs (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  license_id TEXT NOT NULL REFERENCES licenses(id),
  install_id TEXT NOT NULL,
  bound_at INTEGER NOT NULL,
  UNIQUE (license_id, install_id)
);
CREATE TABLE rebinds (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  license_id TEXT NOT NULL REFERENCES licenses(id),
  rebound_at INTEGER NOT NULL
);
CREATE INDEX rebind_window ON rebinds(license_id, rebound_at);

-- The entire check / quota / eviction / insertion is one SQLite statement.
-- D1 batch() supplies the surrounding transaction, including the returned license.
-- Sequence breaks timestamp ties, so simultaneous redeems have a deterministic oldest.
CREATE TRIGGER bind_install BEFORE INSERT ON bound_installs
WHEN NOT EXISTS (
  SELECT 1 FROM bound_installs WHERE license_id = NEW.license_id AND install_id = NEW.install_id
)
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM licenses WHERE id = NEW.license_id AND revoked_at IS NULL AND expires_at > NEW.bound_at
  ) THEN RAISE(ABORT, 'license-invalid') END;
  DELETE FROM rebinds WHERE license_id = NEW.license_id AND rebound_at <= NEW.bound_at - 86400;
  SELECT CASE WHEN
    (SELECT COUNT(*) FROM bound_installs WHERE license_id = NEW.license_id) >= 3 AND
    (SELECT COUNT(*) FROM rebinds WHERE license_id = NEW.license_id) >= 5
  THEN RAISE(ABORT, 'rebind-limit') END;
  INSERT INTO rebinds(license_id, rebound_at)
    SELECT NEW.license_id, NEW.bound_at
    WHERE (SELECT COUNT(*) FROM bound_installs WHERE license_id = NEW.license_id) >= 3;
  DELETE FROM bound_installs WHERE sequence = (
    SELECT sequence FROM bound_installs WHERE license_id = NEW.license_id
    ORDER BY sequence LIMIT 1
  ) AND (SELECT COUNT(*) FROM bound_installs WHERE license_id = NEW.license_id) >= 3;
END;
