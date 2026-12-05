CREATE TABLE author_registrations (
  author_id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  agent_id TEXT NOT NULL UNIQUE,
  wallet TEXT NOT NULL,
  account_id TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'resolver',
  resolver TEXT,
  raw_tx TEXT,
  nonce INTEGER,
  signer TEXT,
  paused INTEGER NOT NULL DEFAULT 0,
  last_attempt INTEGER NOT NULL DEFAULT 0,
  UNIQUE (signer, nonce)
);

-- A parallel request may have prepared the same nonce before an earlier job was mined.
-- Keep its reservation across stage changes and completed registrations.
CREATE TABLE registrar_nonces (
  signer TEXT NOT NULL,
  nonce INTEGER NOT NULL,
  PRIMARY KEY (signer, nonce)
);
CREATE TRIGGER reserve_registrar_nonce BEFORE UPDATE OF raw_tx ON author_registrations
WHEN NEW.raw_tx IS NOT NULL AND OLD.raw_tx IS NULL
BEGIN
  SELECT CASE WHEN EXISTS (SELECT 1 FROM registrar_nonces WHERE signer=NEW.signer AND nonce=NEW.nonce)
    THEN RAISE(IGNORE) END;
  INSERT INTO registrar_nonces(signer, nonce) VALUES (NEW.signer, NEW.nonce);
END;

-- One short-lived hold per login, so two authors do not pay Hedera fees for the same label.
CREATE TABLE author_name_holds (
  author_id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
);
