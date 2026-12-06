CREATE TABLE reader_authorizations (
  challenge TEXT PRIMARY KEY,
  auth_request TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX reader_authorizations_expiry ON reader_authorizations(expires);
