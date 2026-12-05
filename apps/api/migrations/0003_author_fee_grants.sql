CREATE TABLE author_fee_grants (
  author_id TEXT PRIMARY KEY,
  wallet TEXT NOT NULL UNIQUE,
  signer TEXT NOT NULL,
  nonce INTEGER NOT NULL,
  raw_tx TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(signer, nonce)
);
CREATE INDEX author_fee_grants_created ON author_fee_grants(created_at);
