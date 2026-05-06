import type { RuntimeAttachmentRef } from '@web-agent/shared';

export const ATTACHMENT_PROMPT_HEADER = '用户上传了以下附件，均为本机可读路径：';

export function formatAttachmentPrompt(
  attachments: readonly RuntimeAttachmentRef[],
): string {
  if (attachments.length === 0) return '';
  const lines: string[] = [ATTACHMENT_PROMPT_HEADER];
  for (const a of attachments) {
    lines.push(`[引用：${a.absolutePath}]`);
  }
  return lines.join('\n');
}
