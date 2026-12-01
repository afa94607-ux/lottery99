-- Migration 0002: Master 1 / Master 2 Hierarchy, Nicknames, and Auditable Wallet Transfers
-- Additive & non-destructive: preserves 100% of existing accounts, balances, sessions, tickets, and transactions.
PRAGMA foreign_keys=OFF;

CREATE TABLE IF NOT EXISTS accounts_v2 (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  username_lower TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  nickname TEXT,
  role TEXT NOT NULL CHECK(role IN ('OWNER', 'MASTER_1', 'MASTER_2', 'PLAYER')),
  password_hash TEXT NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0 CHECK(balance >= 0),
  credit_limit INTEGER NOT NULL DEFAULT 2000000,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'SUSPENDED')),
  commission_rate REAL NOT NULL DEFAULT 0,
  notes TEXT,
  parent_id TEXT,
  created_by TEXT,
  can_create_sub_masters INTEGER NOT NULL DEFAULT 1,
  username_prefix TEXT,
  created_at TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO accounts_v2 (
  id, username, username_lower, name, nickname, role, password_hash, balance, credit_limit,
  phone, status, commission_rate, notes, parent_id, created_by, can_create_sub_masters, username_prefix,
  created_at, updated_at
)
SELECT
  id, username, username_lower, name, NULL, role, password_hash, balance, credit_limit,
  phone, status, commission_rate, notes, NULL, NULL, 1, NULL,
  created_at, updated_at
FROM accounts;

CREATE TABLE IF NOT EXISTS sessions_v2 (
  token TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('OWNER', 'MASTER_1', 'MASTER_2', 'PLAYER')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (account_id) REFERENCES accounts_v2(id) ON DELETE CASCADE
);

INSERT INTO sessions_v2 (token, account_id, role, created_at, expires_at, revoked)
SELECT token, account_id, role, created_at, expires_at, revoked FROM sessions;

DROP TABLE sessions;
ALTER TABLE sessions_v2 RENAME TO sessions;

DROP TABLE accounts;
ALTER TABLE accounts_v2 RENAME TO accounts;

CREATE INDEX IF NOT EXISTS idx_accounts_role ON accounts(role);
CREATE INDEX IF NOT EXISTS idx_accounts_parent_id ON accounts(parent_id);
CREATE INDEX IF NOT EXISTS idx_accounts_created_by ON accounts(created_by);
CREATE INDEX IF NOT EXISTS idx_sessions_account_id ON sessions(account_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_active ON sessions(token, revoked, expires_at);

ALTER TABLE transactions ADD COLUMN related_user_id TEXT;
ALTER TABLE transactions ADD COLUMN related_username TEXT;
ALTER TABLE transactions ADD COLUMN client_request_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_client_request_id ON transactions(client_request_id);
CREATE INDEX IF NOT EXISTS idx_transactions_related_user_id ON transactions(related_user_id);

PRAGMA foreign_keys=ON;
