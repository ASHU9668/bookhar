-- Additive and repeatable. Apply to existing D1 after backing up.
CREATE TABLE IF NOT EXISTS account_controls (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 suspended INTEGER NOT NULL DEFAULT 0 CHECK(suspended IN (0,1)),
 last_login INTEGER
);
CREATE TABLE IF NOT EXISTS activity_days (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 day INTEGER NOT NULL,
 PRIMARY KEY(user_id,day)
);
CREATE INDEX IF NOT EXISTS activity_day ON activity_days(day,user_id);
CREATE INDEX IF NOT EXISTS users_created_at ON users(created_at);
CREATE TABLE IF NOT EXISTS app_settings (
 key TEXT PRIMARY KEY, value TEXT NOT NULL
);
INSERT OR IGNORE INTO app_settings(key,value) VALUES('maintenance','0'),('tracking_start',CAST(strftime('%s','now') AS TEXT));
CREATE TABLE IF NOT EXISTS announcements (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, message TEXT NOT NULL,
 published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)), updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 category TEXT NOT NULL CHECK(category IN ('bug','idea','other')),
 message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_created ON feedback(created_at);
CREATE TABLE IF NOT EXISTS admin_audit (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, target_id TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_created ON admin_audit(created_at);
