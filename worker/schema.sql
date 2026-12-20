-- Onashoo Cloudflare D1 Schema

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS titles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('bongo', 'simulizi')),
  genre TEXT NOT NULL DEFAULT '',
  year INTEGER NOT NULL DEFAULT 2026,
  rating TEXT NOT NULL DEFAULT '',
  trending INTEGER NOT NULL DEFAULT 0 CHECK (trending IN (0, 1)),
  creator TEXT NOT NULL DEFAULT '',
  audio TEXT NOT NULL DEFAULT 'Swahili' CHECK (
    audio IN ('Swahili', 'Swahili · EN', 'English', 'Swahili · Sub EN', 'Other')
  ),
  runtime TEXT NOT NULL DEFAULT '',
  play_url TEXT NOT NULL DEFAULT '',
  poster_url TEXT NOT NULL DEFAULT '',
  synopsis TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  source_playlist_id TEXT NOT NULL DEFAULT '',
  source_kind TEXT NOT NULL DEFAULT '',
  auto_sync INTEGER NOT NULL DEFAULT 0 CHECK (auto_sync IN (0, 1)),
  sync_season INTEGER NOT NULL DEFAULT 1,
  sync_keyword TEXT NOT NULL DEFAULT '',
  last_synced_at TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS episodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title_id TEXT NOT NULL,
  season INTEGER NOT NULL DEFAULT 1,
  episode_number INTEGER NOT NULL DEFAULT 1,
  episode_title TEXT NOT NULL,
  duration TEXT NOT NULL DEFAULT '',
  play_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft')),
  FOREIGN KEY (title_id) REFERENCES titles(id) ON DELETE CASCADE,
  UNIQUE (title_id, season, episode_number)
);

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  email TEXT UNIQUE,
  avatar_url TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw')),
  episode_reminders INTEGER NOT NULL DEFAULT 1,
  auto_track_watched INTEGER NOT NULL DEFAULT 1,
  tracked_ids_json TEXT NOT NULL DEFAULT '[]',
  watched_movie_ids_json TEXT NOT NULL DEFAULT '[]',
  watched_episodes_json TEXT NOT NULL DEFAULT '{}',
  last_login_at TEXT NOT NULL DEFAULT (datetime('now')),
  session_expires_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS watch_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_date TEXT NOT NULL DEFAULT (date('now')),
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  user_id TEXT NOT NULL DEFAULT 'guest',
  event_type TEXT NOT NULL CHECK (event_type IN ('play', 'complete', 'track', 'rate', 'search')),
  title_id TEXT NOT NULL DEFAULT '',
  season INTEGER,
  episode_number INTEGER,
  watch_minutes INTEGER NOT NULL DEFAULT 0,
  search_query TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS user_ratings (
  user_id TEXT NOT NULL,
  title_id TEXT NOT NULL,
  score REAL NOT NULL CHECK (score >= 1 AND score <= 10),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, title_id),
  FOREIGN KEY (title_id) REFERENCES titles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS creators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  channel_url TEXT NOT NULL,
  uploads_playlist_id TEXT NOT NULL DEFAULT '',
  auto_discover INTEGER NOT NULL DEFAULT 1 CHECK (auto_discover IN (0, 1)),
  discover_format TEXT NOT NULL DEFAULT 'both' CHECK (discover_format IN ('both', 'simulizi', 'bongo')),
  min_movie_views INTEGER NOT NULL DEFAULT 100000,
  last_discovered_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ignored_videos (
  video_id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT 'deleted',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trending_cache (
  cache_key TEXT PRIMARY KEY,
  niche TEXT NOT NULL,
  days INTEGER NOT NULL,
  items_json TEXT NOT NULL DEFAULT '[]',
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_titles_status ON titles(status);
CREATE INDEX IF NOT EXISTS idx_episodes_title ON episodes(title_id, season, episode_number);
CREATE INDEX IF NOT EXISTS idx_events_date_type ON watch_events(event_date, event_type);
CREATE INDEX IF NOT EXISTS idx_events_title ON watch_events(title_id, event_type);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_creators_name ON creators(name);
