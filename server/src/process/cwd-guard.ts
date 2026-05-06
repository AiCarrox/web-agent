import { existsSync, statSync } from 'node:fs';
import type { DB } from '../db/database.js';

export function cwdExists(cwd: string): boolean {
  try {
    if (!existsSync(cwd)) return false;
    return statSync(cwd).isDirectory();
  } catch {
    return false;
  }
}

export interface ActiveRun {
  id: string;
  status: 'starting' | 'running';
}

export function findActiveRunsAtCwd(
  db: DB,
  cwd: string,
  excludeRunId?: string | null,
): ActiveRun[] {
  const sql =
    excludeRunId
      ? "SELECT id, status FROM runs WHERE cwd = ? AND status = 'running' AND id != ?"
      : "SELECT id, status FROM runs WHERE cwd = ? AND status = 'running'";
  const rows = (excludeRunId
    ? db.prepare(sql).all(cwd, excludeRunId)
    : db.prepare(sql).all(cwd)) as ActiveRun[];
  return rows;
}
