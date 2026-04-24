import type Database from 'better-sqlite3'

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS deployments (
      id TEXT PRIMARY KEY,
      git_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      image_tag TEXT,
      port INTEGER,
      url TEXT,
      error TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deployment_id TEXT NOT NULL,
      line TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (deployment_id) REFERENCES deployments(id)
    );
  `)
}
