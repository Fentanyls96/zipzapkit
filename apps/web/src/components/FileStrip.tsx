import { formatFileSize } from '@repo/core';
import { messages as m } from '../messages/en';
export interface StripFile { name: string; bytes: number }
import { fileBadge as badgeForFile } from '@repo/core';
export function fileBadge(name: string) { return badgeForFile(name, m.fileBadgeOther); }
/** Names stay on the device: they are shown here and never sent anywhere. */
export default function FileStrip({ files, onClear }: { files: StripFile[]; onClear?: (() => void) | undefined }) {
  if (!files.length) return null;
  const first = files[0]!, badge = fileBadge(first.name), total = files.reduce((sum, file) => sum + file.bytes, 0);
  return <div className="file-strip" data-testid="file-strip">
    <span className={`type-badge type-${badge.kind}`} aria-hidden="true">{badge.label}</span>
    <span className="file-name">{first.name}</span>
    <span className="file-meta">{files.length > 1 ? `${m.fileMore.replace('{n}', String(files.length - 1))} · ` : ''}{formatFileSize(total)}</span>
    {onClear && <button type="button" className="file-clear" onClick={onClear}>{m.homeRetry}</button>}
  </div>;
}
