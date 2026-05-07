import type { RuntimeAttachmentRef } from '@web-agent/shared';

export const ATTACHMENT_PROMPT_HEADER = '用户上传了以下附件，均为本机可读路径：';

export function formatAttachmentPrompt(
  attachments: readonly RuntimeAttachmentRef[],
): string {
  if (attachments.length === 0) return '';
  const lines: string[] = [ATTACHMENT_PROMPT_HEADER];
  let imageIndex = 0;
  let fileIndex = 0;
  for (const a of attachments) {
    if (a.kind === 'image') {
      imageIndex += 1;
      lines.push(`- [Image #${imageIndex}] ${a.userLabel} ${a.mime}: ${a.absolutePath}`);
    } else {
      fileIndex += 1;
      lines.push(`- [File #${fileIndex}] ${a.userLabel} ${a.mime}: ${a.absolutePath}`);
    }
  }
  return lines.join('\n');
}
