import { expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { daysFrom, runStats } from '../scripts/stats.mjs';

it('prints a plain explanation and exits 1 without credentials', async () => {
  const fetcher = vi.fn(), error = vi.fn();
  expect(await runStats({ env: {}, fetcher, error })).toBe(1); expect(fetcher).not.toHaveBeenCalled();
  expect(error.mock.calls.flat().join(' ')).toMatch(/CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN/);
  try { execFileSync(process.execPath, ['scripts/stats.mjs'], { env: { PATH: process.env.PATH }, stdio: 'pipe' }); throw new Error('expected exit 1'); }
  catch (problem) { expect(problem.status).toBe(1); expect(problem.stderr.toString()).toMatch(/^Set CLOUDFLARE_ACCOUNT_ID/); expect(problem.stderr.toString()).not.toMatch(/\bat .*:\d+|Error:/); }
});

it('queries weighted counts over the requested days and prints every report with aggregate ratios', async () => {
  const log = vi.fn(), error = vi.fn();
  const data = [
    ['page_view', 'pdf-kit', '', 'merge-pdf', 'search.example', 'phone', 100],
    ['intake', 'pdf-kit', 'merge', 'merge-pdf', '', 'phone', 50],
    ['operation_success', 'pdf-kit', 'merge', 'merge-pdf', '', 'phone', 40],
    ['download', 'pdf-kit', 'merge', 'merge-pdf', '', 'phone', 20],
    ['operation_failure', 'pdf-kit', 'merge', 'merge-pdf', '', 'phone', 10],
    ['paywall_shown', 'pdf-kit', 'merge', 'merge-pdf', '', 'phone', 8],
    ['checkout_completed', 'pdf-kit', 'merge', 'merge-pdf', '', 'phone', 2],
  ].map(([event, tool, action, page, referrer, device, count]) => ({ event, tool, action, page, referrer, device, count: String(count) }));
  const fetcher = vi.fn(async () => Response.json({ data }));
  expect(await runStats({ args: ['--days', '14'], env: { CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_API_TOKEN: 'never-print-me' }, fetcher, log, error })).toBe(0);
  expect(fetcher.mock.calls[0][0]).toBe('https://api.cloudflare.com/client/v4/accounts/account/analytics_engine/sql');
  expect(fetcher.mock.calls[0][1].body).toContain("INTERVAL '14' DAY"); expect(fetcher.mock.calls[0][1].body).toContain('SUM(_sample_interval * double1)');
  const output = log.mock.calls.flat().join('\n');
  for (const text of ['/merge-pdf/: 100', 'intake 50 (50.0%)', 'operation_success 40 (80.0%)', 'download 20 (50.0%)', 'pdf-kit / merge: 10', 'search.example: 100', 'phone: 100', 'computer: 0', 'paywall_shown 8 → checkout_completed 2 (25.0%)']) expect(output).toContain(text);
  expect(output).not.toContain('never-print-me'); expect(error).not.toHaveBeenCalled();
});

it('has a seven-day default, rejects unsafe days, and handles empty counts', async () => {
  expect(daysFrom([])).toBe(7);
  for (const value of ['0', '-1', '1.5', 'NaN', "7'; DROP TABLE zipzap_events"]) expect(() => daysFrom(['--days', value])).toThrow();
  const log = vi.fn(); expect(await runStats({ env: { CLOUDFLARE_ACCOUNT_ID: 'account', CLOUDFLARE_API_TOKEN: 'token' }, fetcher: async () => Response.json({ data: [] }), log })).toBe(0);
  expect(log.mock.calls.flat().join('\n')).toContain('(n/a)');
});

it.each(['network', 'http', 'malformed'])('does not expose the token in %s errors', async kind => {
  const error = vi.fn(), log = vi.fn();
  const fetcher = async () => { if (kind === 'network') throw new Error('secret-token'); return kind === 'http' ? new Response('secret-token', { status: 403 }) : Response.json({ errors: ['secret-token'] }); };
  expect(await runStats({ env: { CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 'secret-token' }, fetcher, error, log })).toBe(1);
  expect(error.mock.calls.flat().join(' ')).not.toContain('secret-token'); expect(log).not.toHaveBeenCalled();
});
