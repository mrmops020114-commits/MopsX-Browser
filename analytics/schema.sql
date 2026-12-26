CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  verified_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL DEFAULT '',
  last_country TEXT NOT NULL DEFAULT 'OTHER',
  last_version TEXT NOT NULL DEFAULT 'unknown',
  last_locale TEXT NOT NULL DEFAULT 'unknown'
);

CREATE TABLE IF NOT EXISTS activity (
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  country TEXT NOT NULL,
  version TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'unknown',
  hits INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (profile_id, day)
);

CREATE INDEX IF NOT EXISTS activity_day ON activity(day);
CREATE INDEX IF NOT EXISTS profiles_last_seen ON profiles(last_seen);
CREATE INDEX IF NOT EXISTS profiles_first_day ON profiles(first_day);
CREATE INDEX IF NOT EXISTS profiles_last_day ON profiles(last_day);
