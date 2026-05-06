import { existsSync, readFileSync, writeFileSync, chmodSync, renameSync } from 'node:fs';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';

const DEFAULT_KEY_PATH = '/app/data/secret.key';
const ENV_VAR = 'WEB_AGENT_SECRET_KEY';
const ALG = 'aes-256-gcm';
const IV_LEN = 12;
const KEY_LEN = 32;

export interface SecretBox {
  encrypt(plain: string): string;
  decrypt(cipher: string): string;
}

export function loadMasterKey(path: string = DEFAULT_KEY_PATH): Buffer {
  const fromEnv = process.env[ENV_VAR];
  if (fromEnv && fromEnv.length > 0) {
    const buf = Buffer.from(fromEnv, 'base64');
    if (buf.length !== KEY_LEN) {
      throw new Error(`secret: env ${ENV_VAR} must be base64 of ${KEY_LEN} bytes (got ${buf.length})`);
    }
    return buf;
  }
  if (!existsSync(path)) {
    const fresh = randomBytes(KEY_LEN);
    const tmp = path + '.tmp';
    writeFileSync(tmp, fresh.toString('base64'), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
    chmodSync(path, 0o600);
    return fresh;
  }
  const raw = readFileSync(path, 'utf8').trim();
  const buf = Buffer.from(raw, 'base64');
  if (buf.length !== KEY_LEN) {
    throw new Error(`secret: ${path} must be base64 of ${KEY_LEN} bytes (got ${buf.length})`);
  }
  return buf;
}

export function createSecretBox(key: Buffer): SecretBox {
  if (key.length !== KEY_LEN) {
    throw new Error(`secret: key must be ${KEY_LEN} bytes (got ${key.length})`);
  }
  function encrypt(plain: string): string {
    const iv = randomBytes(IV_LEN);
    const cipher = createCipheriv(ALG, key, iv);
    const ct = Buffer.concat([cipher.update(Buffer.from(plain, 'utf8')), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ct.toString('base64')}`;
  }
  function decrypt(token: string): string {
    const parts = token.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error('secret: invalid cipher format');
    }
    const [, ivB64, tagB64, ctB64] = parts as [string, string, string, string];
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const ct = Buffer.from(ctB64, 'base64');
    if (iv.length !== IV_LEN) throw new Error('secret: invalid iv length');
    const decipher = createDecipheriv(ALG, key, iv);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    return pt.toString('utf8');
  }
  return { encrypt, decrypt };
}

export class SecretBoxHolder implements SecretBox {
  private box: SecretBox;
  constructor(box: SecretBox) {
    this.box = box;
  }
  encrypt(plain: string): string {
    return this.box.encrypt(plain);
  }
  decrypt(cipher: string): string {
    return this.box.decrypt(cipher);
  }
  swap(box: SecretBox): void {
    this.box = box;
  }
}
