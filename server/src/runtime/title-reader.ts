import { readdirSync, readFileSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import Database from 'better-sqlite3';

/**
 * Read the native session/thread title from Claude Code or Codex CLI storage.
 * Returns null if the title cannot be read (silent failure).
 */
export function readNativeTitle(
  homeDir: string,
  runtime: 'claude' | 'codex',
  resumeTarget: string,
): string | null {
  try {
    if (runtime === 'claude') {
      return readClaudeTitle(homeDir, resumeTarget);
    }
    return readCodexTitle(homeDir, resumeTarget);
  } catch {
    return null;
  }
}

function readClaudeTitle(homeDir: string, sessionId: string): string | null {
  const projectsDir = path.join(homeDir, '.claude', 'projects');
  if (!existsSync(projectsDir)) return null;

  // Scan project dirs for the session jsonl file
  for (const dir of readdirSync(projectsDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const jsonlPath = path.join(projectsDir, dir.name, `${sessionId}.jsonl`);
    if (!existsSync(jsonlPath)) continue;

    // Read first few lines to find queue-operation.content
    const data = readFileSync(jsonlPath, 'utf8');
    for (const line of data.split('\n')) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        if (obj.type === 'queue-operation' && typeof obj.content === 'string' && obj.content.trim()) {
          return obj.content.trim().slice(0, 200);
        }
      } catch {
        // skip malformed lines
      }
    }
    return null;
  }
  return null;
}

function readCodexTitle(homeDir: string, threadId: string): string | null {
  const dbPath = path.join(homeDir, '.codex', 'state_5.sqlite');
  if (!existsSync(dbPath)) return null;

  const db = new Database(dbPath, { readonly: true });
  try {
    const row = db.prepare('SELECT title FROM threads WHERE id = ?').get(threadId) as
      | { title: string }
      | undefined;
    return row?.title?.trim().slice(0, 200) || null;
  } finally {
    db.close();
  }
}
