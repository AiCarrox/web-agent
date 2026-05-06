import type { InteractionPending } from '../state/interaction.store';
import { ConfirmPicker } from './ConfirmPicker';
import { RuntimePicker } from './RuntimePicker';
import { ResumePicker } from './ResumePicker';
import { ProfilePicker } from './ProfilePicker';
import { ModelPicker } from './ModelPicker';
import { PermissionPicker } from './PermissionPicker';
import { AttachmentPicker } from './AttachmentPicker';
import { McpSkillPicker } from './McpSkillPicker';

export function PickerForKind({ pending }: { pending: InteractionPending }) {
  switch (pending.kind) {
    case 'confirm':
      return <ConfirmPicker pending={pending} />;
    case 'runtime':
      return <RuntimePicker pending={pending} />;
    case 'resume':
      return <ResumePicker pending={pending} />;
    case 'profile':
      return <ProfilePicker pending={pending} />;
    case 'model':
      return <ModelPicker pending={pending} />;
    case 'permission':
      return <PermissionPicker pending={pending} />;
    case 'attachment':
      return <AttachmentPicker pending={pending} />;
    case 'mcp_skill':
      return <McpSkillPicker pending={pending} />;
    default:
      return null;
  }
}

export const KNOWN_PICKER_KINDS = [
  'confirm',
  'runtime',
  'resume',
  'profile',
  'model',
  'permission',
  'attachment',
  'mcp_skill',
] as const;
