import { Badge } from './Badge';
import type { Tone } from '../../lib/statusMeta';

/** Renders a status from one of the lib/statusMeta maps (label + tone, never color alone). */
export function StatusBadge({ meta }: { meta: { label: string; tone: Tone } | undefined }) {
  if (!meta) return null;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
