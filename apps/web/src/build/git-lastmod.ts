import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

/** Repository-relative path; no path reads the HEAD commit date. Build-time only. */
export function gitLastModified(path?: string): string | undefined {
  try {
    const date = execFileSync('git', [
      'log', '-1', '--format=%cI',
      // Anchor paths at the repository root even when Astro runs in apps/web.
      ...(path === undefined ? [] : ['--', `:(top)${path}`]),
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(date)
      && Number.isFinite(Date.parse(date)) ? date : undefined;
  } catch {
    // Source archives, absent history and missing git must not acquire a build date.
    return undefined;
  }
}

/** A build assertion: fail rather than publish a date newer than HEAD. */
export function assertLastModifiedDates(dates: Iterable<string | undefined>, head: string | undefined): void {
  if (head === undefined) return;
  for (const date of dates) {
    if (date !== undefined) assert.ok(Date.parse(date) <= Date.parse(head), `Sitemap lastmod ${date} is later than HEAD ${head}`);
  }
}
