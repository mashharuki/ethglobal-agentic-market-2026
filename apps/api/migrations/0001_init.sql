-- FetchDog API: D1 schema (specs/001-verified-line-purchase/data-model.md)
-- Amounts are decimal strings of atomic units (0.01 test USDC = '10000').
-- The article body lives in R2 under body_r2_key; only its SHA-256 is kept here.

CREATE TABLE authors (
  id TEXT PRIMARY KEY,                 -- Privy user id
  seller_ens_name TEXT NOT NULL UNIQUE,-- normalized ENS subname
  pay_to_account_id TEXT NOT NULL,     -- cache of the ENS value; ENS is the source of truth
  usdc_associated INTEGER NOT NULL DEFAULT 0,
  usdc_checked_at TEXT                 -- when usdc_associated was last confirmed on the Mirror Node
);

CREATE TABLE articles (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES authors (id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unlisted'))
);

CREATE TABLE article_versions (
  article_id TEXT NOT NULL REFERENCES articles (id),
  version INTEGER NOT NULL CHECK (version >= 1),
  title TEXT NOT NULL,
  preview_json TEXT NOT NULL,          -- VerificationConditions (public)
  price_atomic TEXT NOT NULL CHECK (price_atomic GLOB '[0-9]*' AND price_atomic NOT GLOB '*[^0-9]*'),
  body_sha256 TEXT NOT NULL CHECK (length(body_sha256) = 64),
  body_r2_key TEXT NOT NULL,
  hcs_topic_id TEXT,
  hcs_sequence INTEGER,
  hcs_consensus_timestamp TEXT,
  hcs_submit_tx_id TEXT,               -- saved so a stopped publish can resume without a duplicate
  state TEXT NOT NULL DEFAULT 'stored' CHECK (state IN ('stored', 'hcs_pending', 'sellable')),
  PRIMARY KEY (article_id, version),   -- a version is unique and only ever added
  CHECK (state <> 'sellable' OR (hcs_topic_id IS NOT NULL AND hcs_sequence IS NOT NULL))
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  buyer_account_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  body_sha256 TEXT NOT NULL,
  price_atomic TEXT NOT NULL,
  asset TEXT NOT NULL,
  network TEXT NOT NULL,
  pay_to TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'quoted'
    CHECK (state IN ('quoted', 'verified', 'settling', 'settled', 'failed')),
  recovery_json TEXT,                  -- saved before settling so a dropped response can be recovered
  transaction_id TEXT UNIQUE,          -- one transaction pays for at most one order
  created_at TEXT NOT NULL,
  FOREIGN KEY (article_id, version) REFERENCES article_versions (article_id, version)
);

-- At most one in-flight order per buyer and version: concurrent purchases settle once.
CREATE UNIQUE INDEX orders_one_in_flight
  ON orders (buyer_account_id, article_id, version)
  WHERE state IN ('quoted', 'verified', 'settling');

CREATE TABLE entitlements (
  buyer_account_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  transaction_id TEXT NOT NULL UNIQUE,
  buyer_public_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (buyer_account_id, article_id, version),
  FOREIGN KEY (article_id, version) REFERENCES article_versions (article_id, version)
);

CREATE TABLE redeem_challenges (
  nonce TEXT PRIMARY KEY,              -- issued by the server; consumed once
  article_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  origin TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT
);
