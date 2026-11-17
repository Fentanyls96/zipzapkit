/** Measured operation wall time, never a static performance claim. */
export function formatDuration(elapsedMs: number, locale = 'en'): string {
  const ms = Math.max(0, elapsedMs);
  return ms < 100 ? `${Math.round(ms)} ms` : `${new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / 1000)} s`;
}
