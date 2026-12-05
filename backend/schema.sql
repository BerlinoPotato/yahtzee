PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, admin_hash TEXT NOT NULL, name TEXT NOT NULL, max_rounds INTEGER NOT NULL CHECK(max_rounds IN(6,10,13)), round INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'setup' CHECK(status IN('setup','playing','finished')), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS scores(player_id TEXT NOT NULL REFERENCES players(id), round INTEGER NOT NULL, category INTEGER NOT NULL CHECK(category BETWEEN 0 AND 12), value INTEGER NOT NULL CHECK(value BETWEEN 0 AND 50), extra INTEGER NOT NULL DEFAULT 0 CHECK(extra IN(0,1)), created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(player_id,round), UNIQUE(player_id,category)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS players_by_game ON players(game_id);
CREATE TRIGGER IF NOT EXISTS scores_no_update BEFORE UPDATE ON scores BEGIN SELECT RAISE(ABORT,'Confirmed score is locked'); END;
CREATE TRIGGER IF NOT EXISTS scores_no_delete BEFORE DELETE ON scores BEGIN SELECT RAISE(ABORT,'Confirmed score is locked'); END;
CREATE TRIGGER IF NOT EXISTS scores_validate BEFORE INSERT ON scores BEGIN
SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM players p JOIN games g ON g.id=p.game_id WHERE p.id=NEW.player_id AND g.status='playing' AND g.round=NEW.round) THEN RAISE(ABORT,'Round closed') END;
SELECT CASE WHEN NEW.extra=1 AND NOT EXISTS(SELECT 1 FROM scores WHERE player_id=NEW.player_id AND category=11 AND value=50 AND round<NEW.round) THEN RAISE(ABORT,'First Yahtzee must score 50') END;
SELECT CASE WHEN NEW.category<6 AND (NEW.value%(NEW.category+1)!=0 OR NEW.value>5*(NEW.category+1)) THEN RAISE(ABORT,'Invalid upper score') WHEN NEW.category IN(6,7,12) AND NEW.value NOT IN(0) AND NEW.value NOT BETWEEN 5 AND 30 THEN RAISE(ABORT,'Invalid dice sum') WHEN NEW.category=8 AND NEW.value NOT IN(0,25) THEN RAISE(ABORT,'Invalid full house') WHEN NEW.category=9 AND NEW.value NOT IN(0,30) THEN RAISE(ABORT,'Invalid small straight') WHEN NEW.category=10 AND NEW.value NOT IN(0,40) THEN RAISE(ABORT,'Invalid large straight') WHEN NEW.category=11 AND NEW.value NOT IN(0,50) THEN RAISE(ABORT,'Invalid Yahtzee') END;
END;

-- Guard against INSERT OR REPLACE even when SQLite's recursive triggers are off.
-- Keep this trigger separate so applying the schema also upgrades existing databases.
CREATE TRIGGER IF NOT EXISTS scores_guard_insert BEFORE INSERT ON scores BEGIN
  SELECT CASE
    WHEN typeof(NEW.round) != 'integer' OR typeof(NEW.category) != 'integer'
      OR typeof(NEW.value) != 'integer' OR typeof(NEW.extra) != 'integer'
      THEN RAISE(ABORT, 'Score fields must be integers')
    WHEN EXISTS (SELECT 1 FROM scores WHERE player_id = NEW.player_id AND round = NEW.round)
      OR EXISTS (SELECT 1 FROM scores WHERE player_id = NEW.player_id AND category = NEW.category)
      THEN RAISE(ABORT, 'Confirmed score already exists')
  END;
END;

-- Protect legacy scores tables that still use SQLite's implicit row identity.
-- D1 enforces foreign keys. Each confirmed score adds one compact key record.
CREATE TABLE IF NOT EXISTS score_commitments (
  player_id TEXT NOT NULL,
  round INTEGER NOT NULL,
  PRIMARY KEY (player_id, round),
  FOREIGN KEY (player_id, round) REFERENCES scores(player_id, round) ON DELETE RESTRICT
) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS score_commitments_no_update BEFORE UPDATE ON score_commitments BEGIN
  SELECT RAISE(ABORT, 'Confirmed score key is locked');
END;
CREATE TRIGGER IF NOT EXISTS score_commitments_no_delete BEFORE DELETE ON score_commitments BEGIN
  SELECT RAISE(ABORT, 'Confirmed score key is locked');
END;
CREATE TRIGGER IF NOT EXISTS scores_record_commitment AFTER INSERT ON scores BEGIN
  INSERT INTO score_commitments (player_id, round) VALUES (NEW.player_id, NEW.round);
END;

INSERT OR IGNORE INTO score_commitments (player_id, round)
SELECT player_id, round FROM scores;
