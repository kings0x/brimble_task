import type Database from 'better-sqlite3'

function tableExists(db: Database.Database, tableName: string): boolean {
  const row = db
    .prepare(
      `
        SELECT name
        FROM sqlite_master
        WHERE type = 'table'
          AND name = ?
      `,
    )
    .get(tableName) as { name: string } | undefined

  return Boolean(row)
}

function getTableColumns(db: Database.Database, tableName: string): string[] {
  return (
    db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>
  ).map((column) => column.name)
}

function shouldResetSchema(db: Database.Database): boolean {
  if (!tableExists(db, 'projects')) {
    return tableExists(db, 'deployments') || tableExists(db, 'logs')
  }

  const projectColumns = new Set(getTableColumns(db, 'projects'))
  const deploymentColumns = new Set(getTableColumns(db, 'deployments'))

  return (
    !projectColumns.has('name') ||
    !projectColumns.has('git_url') ||
    !deploymentColumns.has('project_id')
  )
}

export function runMigrations(db: Database.Database): void {
  if (shouldResetSchema(db)) {
    db.exec(`
      DROP TABLE IF EXISTS logs;
      DROP TABLE IF EXISTS deployments;
      DROP TABLE IF EXISTS projects;
    `)
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      git_url TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deployments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      git_url TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      image_tag TEXT,
      port INTEGER,
      url TEXT,
      error TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deployment_id TEXT NOT NULL,
      line TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (deployment_id) REFERENCES deployments(id) ON DELETE CASCADE
    );
  `)
}
