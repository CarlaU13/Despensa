-- Existing sessions remain assigned to the original account.
-- Inventory data is not copied or changed.
ALTER TABLE sessions ADD COLUMN account_key TEXT NOT NULL DEFAULT 'primary' CHECK(account_key IN ('primary','second'));
CREATE INDEX sessions_account ON sessions(account_key);
