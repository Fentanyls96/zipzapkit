import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fileBadge, formatFileSize, formatNumber } from '@repo/core';
import type { ArtifactRef, WorkspaceHost } from '@repo/core/contract';
export { CheckOption, OptionField, PrivacyLine } from '../../../pdf-kit/src/ui/ToolLayout';

/** Pieces of the shared tool workspace (files on the left, choices on the right) for the image actions. */

/** An object URL for a file in the workspace store, released when the file or the component goes. */
export function usePicture(host: WorkspaceHost, file: ArtifactRef | undefined) {
  const [source, setSource] = useState<{ id: string; url?: string; failed?: boolean }>();
  useEffect(() => {
    let ended = false;
    let url: string | undefined;
    setSource(undefined);
    if (!file) return;
    void host.files.read(file).then(bytes => {
      if (ended) return;
      url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: file.type }));
      setSource({ id: file.id, url });
    }).catch(() => { if (!ended) setSource({ id: file.id, failed: true }); });
    return () => {
      ended = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [host, file?.id]);
  return source?.id === file?.id ? source : undefined;
}

export function Picture({ host, file, preview, alt = '' }: { host: WorkspaceHost; file: ArtifactRef; preview?: string | undefined; alt?: string }) {
  const source = usePicture(host, preview ? undefined : file);
  const image = preview ?? source?.url;
  return image ? <img src={image} alt={alt} loading={preview ? 'eager' : 'lazy'} /> : null;
}

export interface CardItem {
  file: ArtifactRef;
  /** The name shown on the card: the result's name once there is one. */
  name?: string | undefined;
  meta: ReactNode[];
  /** Why this file needs a look, or where it is while running. */
  status?: ReactNode;
  /** A picture to show instead of the file itself (a live preview). */
  preview?: string | undefined;
  previewLabel?: string | undefined;
  extra?: ReactNode;
}
interface Order { onMove: (from: number, to: number) => void; earlier: string; later: string }
/** One card per file: picture, name, meta line, remove control; the last cell adds files. */
export function ImageCards({ host, items, selected, onSelect, selectLabel, onRemove, removeLabel, removeSymbol, busy, onAdd, addLabel, order }: {
  host: WorkspaceHost; items: CardItem[]; selected?: string | undefined; onSelect?: ((id: string) => void) | undefined; selectLabel: string;
  onRemove?: ((file: ArtifactRef) => void) | undefined; removeLabel: string; removeSymbol: string; busy: boolean;
  onAdd?: (() => void) | undefined; addLabel: string; order?: Order | undefined;
}) {
  const drag = useRef<number>(undefined);
  return <ul className="tool-file-cards image-cards">
    {items.map((item, index) => {
      const { file } = item;
      const picture = <Picture host={host} file={file} preview={item.preview} alt={item.preview ? item.previewLabel ?? '' : ''} />;
      return <li className={file.id === selected ? 'tool-file-card is-selected' : 'tool-file-card'} key={file.id} data-testid={`image-file-${index}`}
        draggable={!!order && !busy}
        onDragStart={event => { drag.current = index; event.dataTransfer.setData('text/plain', ''); }}
        onDragOver={event => { if (order && drag.current !== undefined) event.preventDefault(); }}
        onDrop={event => {
          if (!order || drag.current === undefined) return;
          event.preventDefault();
          event.stopPropagation();
          order.onMove(drag.current, index);
          drag.current = undefined;
        }} onDragEnd={() => { drag.current = undefined; }}>
        {order && <span className="tool-num">{formatNumber(index + 1, host.locale)}</span>}
        {onSelect ? <button type="button" className="tool-thumb" aria-pressed={file.id === selected} aria-label={selectLabel.replace('{name}', file.name)}
          onClick={() => onSelect(file.id)}>{picture}</button> : <div className="tool-thumb">{picture}</div>}
        <strong className="tool-file-name" title={item.name ?? file.name}>{item.name ?? file.name}</strong>
        {item.meta.map((line, key) => <p className="tool-file-meta" key={key}>{line}</p>)}
        {item.status}
        {onRemove && <button className="secondary tool-remove" type="button" disabled={busy} onClick={() => onRemove(file)}
          aria-label={removeLabel.replace('{name}', file.name)}>{removeSymbol}</button>}
        {order && <div className="tool-file-moves">
          <button className="secondary" type="button" disabled={busy || index === 0} onClick={() => order.onMove(index, index - 1)}>{order.earlier}</button>
          <button className="secondary" type="button" disabled={busy || index === items.length - 1} onClick={() => order.onMove(index, index + 1)}>{order.later}</button>
        </div>}
        {item.extra}
      </li>;
    })}
    {onAdd && <li className="tool-add-cell"><button className="tool-file-add" type="button" disabled={busy} onClick={onAdd}><span aria-hidden="true">+</span>{addLabel}</button></li>}
  </ul>;
}

/** "2.4 MB → 610 KB" from the catalog's "{before} → {after}"; the sizes come from this run's files. */
export function changeLine(template: string, before: ReactNode, after: ReactNode) {
  const [head = '', rest = ''] = template.split('{before}'), [middle = '', tail = ''] = rest.split('{after}');
  return <>{head}{before}{middle}{after}{tail}</>;
}

/** The single file of a one-image editor: type badge, name, size, and a way to choose another file. */
export function ImageStrip({ file, locale, other, changeLabel, onChange }: { file: ArtifactRef; locale: string; other: string; changeLabel: string; onChange: () => void }) {
  const badge = fileBadge(file.name, other);
  return <div className="file-strip image-strip">
    <span className={`type-badge type-${badge.kind}`} aria-hidden="true">{badge.label}</span>
    <span className="file-name">{file.name}</span>
    <span className="file-meta">{formatFileSize(file.bytes, locale)}</span>
    <button type="button" className="file-clear" onClick={onChange}>{changeLabel}</button>
  </div>;
}

/** The before/after pair for the selected card, under the cards. */
export function Comparison({ before, after, beforeLabel, afterLabel, beforeCaption, afterCaption, afterAlt, name, empty, loading, onError }: {
  before?: string | undefined; after?: string | undefined; beforeLabel: string; afterLabel: string; beforeCaption?: string | undefined; afterCaption?: string | undefined; afterAlt?: string | undefined;
  name: string; empty: string; loading: string; onError?: (() => void) | undefined;
}) {
  return <div className="image-comparison" aria-busy={!before}>
    {[false, true].map(isAfter => {
      const url = isAfter ? after : before, label = isAfter ? afterLabel : beforeLabel, caption = isAfter ? afterCaption : beforeCaption;
      return <figure key={String(isAfter)}>
        <figcaption>{label}{caption && <span className="muted"> {caption}</span>}</figcaption>
        {url ? <img src={url} alt={isAfter && afterAlt ? afterAlt : `${label}: ${name}`} onError={onError} /> : <p className="muted">{isAfter ? empty : loading}</p>}
      </figure>;
    })}
  </div>;
}

export function Foot({ outcome, children, lock }: { outcome: ReactNode; children: ReactNode; lock: ReactNode }) {
  return <div className="tool-side-foot">{outcome}{children}{lock}</div>;
}
