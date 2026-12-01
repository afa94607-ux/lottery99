-- Rollback Plan for Migration 0002
-- Only run if reverting Master 1 / Master 2 support (deletes MASTER_1 / MASTER_2 accounts and sessions).
PRAGMA foreign_keys=OFF;

DELETE FROM sessions WHERE role IN ('MASTER_1', 'MASTER_2');
DELETE FROM accounts WHERE role IN ('MASTER_1', 'MASTER_2');

CREATE TABLE IF NOT EXISTS accounts_v1 (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  username_lower TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('OWNER', 'PLAYER')),
  password_hash TEXT NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0 CHECK(balance >= 0),
  credit_limit INTEGER NOT NULL DEFAULT 2000000,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'SUSPENDED')),
  commission_rate REAL NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO accounts_v1 (
  id, username, username_lower, name, role, password_hash, balance, credit_limit,
  phone, status, commission_rate, notes, created_at, updated_at
)
SELECT
  id, username, username_lower, name, role, password_hash, balance, credit_limit,
  phone, status, commission_rate, notes, created_at, updated_at
FROM accounts
WHERE role IN ('OWNER', 'PLAYER');

CREATE TABLE IF NOT EXISTS sessions_v1 (
  token TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('OWNER', 'PLAYER')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (account_id) REFERENCES accounts_v1(id) ON DELETE CASCADE
);

INSERT INTO sessions_v1 (token, account_id, role, created_at, expires_at, revoked)
SELECT token, account_id, role, created_at, expires_at, revoked
FROM sessions
WHERE role IN ('OWNER', 'PLAYER');

DROP TABLE sessions;
ALTER TABLE sessions_v1 RENAME TO sessions;
DROP TABLE accounts;
ALTER TABLE accounts_v1 RENAME TO accounts;

CREATE INDEX IF NOT EXISTS idx_sessions_account_id ON sessions(account_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_active ON sessions(token, revoked, expires_at);

PRAGMA foreign_keys=ON;
