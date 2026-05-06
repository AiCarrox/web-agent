export const ATTACHMENT_MIME_WHITELIST: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'application/json',
]);

export function isMimeAllowed(mime: string): boolean {
  if (!mime) return false;
  const m = mime.toLowerCase().trim();
  if (ATTACHMENT_MIME_WHITELIST.has(m)) return true;
  if (m.startsWith('text/x-')) return true;
  return false;
}
