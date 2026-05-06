import {
  existsSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { DB } from '../db/database.js';
import { createSecretBox, type SecretBox, SecretBoxHolder } from '../crypto/secret.js';

const KEY_LEN = 32;

interface SecretRow {
  table: 'profiles' | 'mcp_servers';
  id: string;
  ciphertext: string;
}

export interface RotateResult {
  rotatedRows: number;
  rotatedAt: number;
}

export class SecurityService {
  constructor(
    private readonly db: DB,
    private readonly keyPath: string,
    private readonly holder: SecretBoxHolder,
  ) {}

  rotateKey(): RotateResult {
    const oldBox: SecretBox = this.holder;
    const rows = this.snapshot();
    const plaintexts: Array<{ row: SecretRow; plain: string }> = rows.map((r) => ({
      row: r,
      plain: oldBox.decrypt(r.ciphertext),
    }));

    const newKey = randomBytes(KEY_LEN);
    const newBox = createSecretBox(newKey);
    const reEnc = plaintexts.map(({ row, plain }) => ({ row, ct: newBox.encrypt(plain) }));

    const tmpPath = this.keyPath + '.new';
    const cleanupTmp = (): void => {
      try {
        if (existsSync(tmpPath)) unlinkSync(tmpPath);
      } catch {
        /* ignore */
      }
    };
    try {
      writeFileSync(tmpPath, newKey.toString('base64'), { mode: 0o600 });
    } catch (e) {
      cleanupTmp();
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`rotate_write_tmp_failed: ${msg}`);
    }

    const tx = this.db.transaction((items: Array<{ row: SecretRow; ct: string }>) => {
      const upProfile = this.db.prepare(
        'UPDATE profiles SET secrets = ?, updated_at = ? WHERE id = ?',
      );
      const upMcp = this.db.prepare(
        'UPDATE mcp_servers SET secrets = ?, updated_at = ? WHERE id = ?',
      );
      const now = Date.now();
      for (const { row, ct } of items) {
        if (row.table === 'profiles') upProfile.run(ct, now, row.id);
        else upMcp.run(ct, now, row.id);
      }
    });
    try {
      tx(reEnc);
    } catch (e) {
      cleanupTmp();
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`rotate_db_update_failed: ${msg}`);
    }

    try {
      renameSync(tmpPath, this.keyPath);
    } catch (e) {
      this.restoreOldCiphertexts(rows);
      cleanupTmp();
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`rotate_rename_failed: ${msg}`);
    }

    this.holder.swap(newBox);
    return { rotatedRows: reEnc.length, rotatedAt: Date.now() };
  }

  keyFingerprint(): { exists: boolean; size: number; mtimeMs: number | null } {
    if (!existsSync(this.keyPath)) return { exists: false, size: 0, mtimeMs: null };
    const st = statSync(this.keyPath);
    return { exists: true, size: st.size, mtimeMs: st.mtimeMs };
  }

  keyContentHashHex(): string | null {
    if (!existsSync(this.keyPath)) return null;
    const buf = readFileSync(this.keyPath);
    let h = 5381;
    for (const b of buf) h = ((h << 5) + h + b) | 0;
    return (h >>> 0).toString(16);
  }

  private snapshot(): SecretRow[] {
    const profileRows = this.db
      .prepare('SELECT id, secrets FROM profiles WHERE secrets IS NOT NULL')
      .all() as Array<{ id: string; secrets: string }>;
    const mcpRows = this.db
      .prepare('SELECT id, secrets FROM mcp_servers WHERE secrets IS NOT NULL')
      .all() as Array<{ id: string; secrets: string }>;
    const out: SecretRow[] = [];
    for (const r of profileRows) out.push({ table: 'profiles', id: r.id, ciphertext: r.secrets });
    for (const r of mcpRows) out.push({ table: 'mcp_servers', id: r.id, ciphertext: r.secrets });
    return out;
  }

  private restoreOldCiphertexts(rows: SecretRow[]): void {
    const tx = this.db.transaction((items: SecretRow[]) => {
      const upProfile = this.db.prepare(
        'UPDATE profiles SET secrets = ?, updated_at = ? WHERE id = ?',
      );
      const upMcp = this.db.prepare(
        'UPDATE mcp_servers SET secrets = ?, updated_at = ? WHERE id = ?',
      );
      const now = Date.now();
      for (const r of items) {
        if (r.table === 'profiles') upProfile.run(r.ciphertext, now, r.id);
        else upMcp.run(r.ciphertext, now, r.id);
      }
    });
    try {
      tx(rows);
    } catch {
      /* best effort restore — original key still on disk so old ct decrypts */
    }
  }
}
