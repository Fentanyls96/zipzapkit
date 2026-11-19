import { type ReactNode } from 'react';
import type { SceneGeometry } from '../scene-geometry';
import { useCopy, englishCopy } from '../locale-copy';
export type KitState = 'idle' | 'over' | 'working' | 'done' | 'error';
export function bubbleText(state: KitState, idle?: string, messages = englishCopy.messages) {
  return state === 'idle' ? (idle ?? messages.bubbleIdle) : messages.bubbles[state];
}

/** Brief v4.1: a plain dashed drop box with no mascot. The title line carries what the kitten used to say. */
export const boltPath = 'M9.5 0 1 11h5.5L5 20l10-12.5H9z';
export default function BoxScene({ state, idle, compact = false, geometry, frozen = false, bubble, plain = false, children }: { state: KitState; idle?: string; compact?: boolean; geometry?: SceneGeometry | undefined; frozen?: boolean | undefined; bubble?: string | undefined; plain?: boolean; children?: ReactNode }) {
  const {messages:m} = useCopy();
  if (compact) return <span className="box-scene box-scene-compact" data-state={state} data-box-scene data-frozen={frozen || undefined} aria-hidden="true"><svg className="box-bolt" viewBox="0 0 16 20" focusable="false"><path d={boltPath} /></svg></span>;
  return <div className="box-scene" data-state={state} data-box-scene data-frozen={frozen || undefined} data-layout={geometry ? geometry.minWidth ? 'desktop' : 'phone' : undefined}>
    <div className="box-face">
      {!plain && <svg className="box-bolt" viewBox="0 0 16 20" aria-hidden="true" focusable="false"><path d={boltPath} /></svg>}
      <p className="box-title" aria-hidden="true">{bubble ?? bubbleText(state, idle, m)}</p>
      {!plain && <p className="box-or" aria-hidden="true">{m.or}</p>}
      <div className="box-label">{children}</div>
      <p className="box-privacy" aria-hidden="true"><svg viewBox="0 0 16 18" aria-hidden="true" focusable="false"><rect x="1" y="7" width="14" height="10" rx="2.5" /><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" /></svg>{m.privacyTag}</p>
    </div>
  </div>;
}
