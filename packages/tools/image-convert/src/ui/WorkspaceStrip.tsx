import type { ReactNode } from 'react';
/** The production workspace strip, also rendered by the scene review sheet. */
export default function WorkspaceStrip({ scene, headline, reset, onReset, completion, finished = false }: {
  scene?: ReactNode | undefined; headline: string | undefined; reset: string | undefined;
  onReset: () => void; completion?: string | undefined; finished?: boolean;
}) {
  return <div className="workspace-heading">{scene}<div role="status" aria-live="polite" aria-atomic="true"><h2 className="workspace-status" data-testid={finished ? 'batch-summary' : undefined}>{headline}</h2>{completion && <p>{completion}</p>}</div><button className="reset-link" onClick={onReset}>{reset}</button></div>;
}
