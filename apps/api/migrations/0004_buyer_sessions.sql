CREATE TABLE buyer_sessions (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, address TEXT NOT NULL,
 ens TEXT, budget INTEGER NOT NULL CHECK(budget BETWEEN 0 AND 1000000),
 allow_association INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX buyer_active_owner ON buyer_sessions(owner) WHERE revoked=0;
CREATE TABLE buyer_jobs (
 id TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES buyer_sessions(id) ON DELETE CASCADE,
 article TEXT NOT NULL, version INTEGER NOT NULL, price INTEGER NOT NULL CHECK(price >= 0),
 state TEXT NOT NULL DEFAULT 'queued', result TEXT,
 UNIQUE(session,article,version)
);
