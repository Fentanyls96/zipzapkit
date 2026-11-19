import { formatFileSize } from '@repo/core';
import { useCopy, englishCopy } from '../locale-copy';
export interface StripFile { name: string; bytes: number }
import { fileBadge as badgeForFile } from '@repo/core';
export function fileBadge(name: string, other = englishCopy.messages.fileBadgeOther) { return badgeForFile(name, other); }
/** Names stay on the device: they are shown here and never sent anywhere. */
export default function FileStrip({ files, onClear }: { files: StripFile[]; onClear?: (() => void) | undefined }) {
  const {messages:m, locale} = useCopy();
  if (!files.length) return null;
  const first = files[0]!, badge = fileBadge(first.name, m.fileBadgeOther), total = files.reduce((sum, file) => sum + file.bytes, 0);
  return <div className="file-strip" data-testid="file-strip">
    <span className={`type-badge type-${badge.kind}`} aria-hidden="true">{badge.label}</span>
    <span className="file-name">{first.name}</span>
    <span className="file-meta">{files.length > 1 ? `${m.fileMore.replace('{n}', new Intl.NumberFormat(locale).format(files.length - 1))} · ` : ''}{formatFileSize(total, locale)}</span>
    {onClear && <button type="button" className="file-clear" onClick={onClear}>{m.homeRetry}</button>}
  </div>;
}
