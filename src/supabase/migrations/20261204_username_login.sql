ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS login_name TEXT;

UPDATE accounts
SET login_name = lower(btrim(name))
WHERE login_name IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_login_name_unique
  ON accounts (lower(btrim(login_name)))
  WHERE login_name IS NOT NULL;
