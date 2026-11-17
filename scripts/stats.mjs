import { pathToFileURL } from 'node:url';

export function daysFrom(args) {
  if (!args.length) return 7;
  if (args.length !== 2 || args[0] !== '--days' || !/^\d+$/.test(args[1])) throw new Error('Use npm run stats -- --days <positive whole number>.');
  const days = Number(args[1]);
  if (!Number.isSafeInteger(days) || days < 1) throw new Error('--days must be a positive whole number.');
  return days;
}

export function printStats(rows, days, log) {
  // Analytics Engine samples events; SQL weights each point by _sample_interval.
  const sum = (event, test = () => true) => rows.filter(row => row.event === event && test(row)).reduce((count, row) => count + Number(row.count), 0);
  const percentage = (next, previous) => previous ? `${(100 * next / previous).toFixed(1)}%` : 'n/a';
  const groups = (field, event) => {
    const counts = new Map();
    for (const row of rows) if (!event || row.event === event) counts.set(row[field], (counts.get(row[field]) ?? 0) + Number(row.count));
    return [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  };
  log(`Usage counts — last ${days} days`);
  log('Aggregate event ratios; events are not linked to people or sessions.');
  log('\nPage views by page');
  for (const [page, count] of groups('page', 'page_view')) log(`  /${page ? `${page}/` : ''}: ${count}`);
  log('\nTool funnels (percentage of preceding step)');
  for (const tool of [...new Set(rows.map(row => row.tool).filter(Boolean))].sort()) {
    const counts = ['page_view', 'intake', 'operation_success', 'download'].map(event => sum(event, row => row.tool === tool));
    log(`  ${tool}: page_view ${counts[0]} → intake ${counts[1]} (${percentage(counts[1], counts[0])}) → operation_success ${counts[2]} (${percentage(counts[2], counts[1])}) → download ${counts[3]} (${percentage(counts[3], counts[2])})`);
  }
  log('\nFailures by tool and action');
  const failures = new Map();
  for (const row of rows.filter(row => row.event === 'operation_failure')) {
    const key = `${row.tool || '(no tool)'} / ${row.action || '(no action)'}`;
    failures.set(key, (failures.get(key) ?? 0) + Number(row.count));
  }
  for (const [key, count] of [...failures].sort((a,b) => b[1] - a[1])) log(`  ${key}: ${count}`);
  log('\nTop referrers (page views)');
  for (const [referrer, count] of groups('referrer', 'page_view').slice(0, 20)) log(`  ${referrer || '(direct or same site)'}: ${count}`);
  log('\nPhone versus computer (page views)');
  for (const device of ['phone', 'computer']) log(`  ${device}: ${sum('page_view', row => row.device === device)}`);
  const shown = sum('paywall_shown'), completed = sum('checkout_completed');
  log(`\npaywall_shown ${shown} → checkout_completed ${completed} (${percentage(completed, shown)})`);
}

export async function runStats({ args = process.argv.slice(2), env = process.env, fetcher = fetch, log = console.log, error = console.error } = {}) {
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_API_TOKEN) {
    error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (with Account Analytics Read permission), then run npm run stats.');
    return 1;
  }
  let days;
  try { days = daysFrom(args); } catch (problem) { error(problem.message); return 1; }
  const sql = `SELECT blob1 AS event, blob2 AS tool, blob3 AS action, blob4 AS page, blob5 AS referrer, blob6 AS device, SUM(_sample_interval * double1) AS count FROM zipzap_events WHERE timestamp >= NOW() - INTERVAL '${days}' DAY GROUP BY event, tool, action, page, referrer, device FORMAT JSON`;
  try {
    const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/analytics_engine/sql`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'text/plain' }, body: sql,
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) { error(`Cloudflare usage query failed (HTTP ${response.status}). Check the account, token and Analytics Read permission.`); return 1; }
    const result = await response.json();
    if (!Array.isArray(result.data) || result.data.some(row => !['event','tool','action','page','referrer','device'].every(key => typeof row[key] === 'string') || !Number.isFinite(Number(row.count)) || Number(row.count) < 0)) {
      error('Cloudflare returned an unexpected usage-count response.'); return 1;
    }
    printStats(result.data, days, log);
    return 0;
  } catch { error('Could not read usage counts from Cloudflare. Check the connection and credentials.'); return 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runStats();
