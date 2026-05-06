const STORAGE_KEY = 'web-agent-lastseq';

type LastSeqMap = Record<string, number>;

function readMap(): LastSeqMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: LastSeqMap = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          out[k] = Math.floor(v);
        }
      }
      return out;
    }
    return {};
  } catch {
    return {};
  }
}

function writeMap(m: LastSeqMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(m));
  } catch {
    /* ignore quota */
  }
}

export function getLastSeq(sessionId: string): number {
  const m = readMap();
  return m[sessionId] ?? 0;
}

export function recordSeq(sessionId: string, seq: number): void {
  if (!Number.isFinite(seq) || seq < 0) return;
  const m = readMap();
  const cur = m[sessionId] ?? 0;
  if (seq > cur) {
    m[sessionId] = Math.floor(seq);
    writeMap(m);
  }
}

export function clearSeq(sessionId: string): void {
  const m = readMap();
  if (sessionId in m) {
    delete m[sessionId];
    writeMap(m);
  }
}

export function clearAllSeq(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
