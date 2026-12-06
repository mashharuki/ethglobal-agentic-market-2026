-- NULL keeps pre-existing sessions on the browser signer.
ALTER TABLE buyer_sessions ADD COLUMN wallet_id TEXT;
ALTER TABLE buyer_sessions ADD COLUMN policy_id TEXT;
ALTER TABLE buyer_sessions ADD COLUMN activated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE buyer_jobs ADD COLUMN claimed_at INTEGER;
