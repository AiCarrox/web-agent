import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { DB } from './database.js';

const LATEST_VERSION = 1;
const HERE = dirname(fileURLToPath(import.meta.url));
const V1_PATH = join(HERE, 'sql', 'v1.sql');

export function getCurrentVersion(db: DB): number {
  try {
    const row = db
      .prepare("SELECT value FROM meta WHERE key='schema_version'")
      .get() as { value: string } | undefined;
    return row ? Number(row.value) : 0;
  } catch {
    return 0;
  }
}

export function migrate(db: DB, log: (msg: string) => void = console.log): void {
  const current = getCurrentVersion(db);
  if (current >= LATEST_VERSION) {
    log(`migrate: up-to-date (v${current})`);
    return;
  }
  if (current === 0) {
    const sql = readFileSync(V1_PATH, 'utf8');
    const apply = db.transaction(() => {
      db.exec(sql);
      db.prepare(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)",
      ).run(String(LATEST_VERSION));
    });
    apply();
    log(`migrate: applied v1`);
    return;
  }
  throw new Error(
    `migrate: unsupported current version ${current} (latest ${LATEST_VERSION})`,
  );
}
