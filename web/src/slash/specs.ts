export interface SlashCommandSpec {
  name: string;
  hint: string;
  params?: string;
}

export const SLASH_COMMAND_SPECS: SlashCommandSpec[] = [
  { name: '/clear', hint: '插入会话分隔标记（不清本地视图）' },
  { name: '/model', hint: '切换或选择模型', params: '<id?>' },
  { name: '/mode', hint: '切换权限模式', params: '<standard|yolo>' },
  { name: '/cost', hint: '查看本会话累计成本' },
  { name: '/cwd', hint: '切换工作目录', params: '<path?>' },
  { name: '/profile', hint: '切换或选择 profile', params: '<id?>' },
  { name: '/resume', hint: '选择会话恢复目标' },
  { name: '/help', hint: '列出所有 slash 命令' },
];

export function specPrefix(text: string): string {
  const t = text.trimStart();
  if (!t.startsWith('/')) return '';
  const i = t.indexOf(' ');
  return i === -1 ? t : t.slice(0, i);
}

export function filterByPrefix(text: string): SlashCommandSpec[] {
  const head = specPrefix(text);
  if (!head) return [];
  if (head === '/') return SLASH_COMMAND_SPECS.slice();
  return SLASH_COMMAND_SPECS.filter((c) => c.name.startsWith(head));
}
