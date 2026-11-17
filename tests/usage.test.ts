import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUsage, pageUsageContext, usageAction, usageEvents } from '../apps/web/src/usage';
import { manifest as pdfManifest } from '../packages/tools/pdf-kit/src/manifest';
import { manifest as statementManifest } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { manifest as imageManifest } from '../packages/tools/image-convert/src/manifest';

const manifest = { id: 'pdf-kit', actions: [{ id: 'merge' }, { id: 'text' }] };
const beacon = vi.fn();
beforeEach(() => {
  vi.stubEnv('DEV', false); vi.stubEnv('MODE', 'production'); vi.stubEnv('VITEST', ''); vi.stubEnv('PUBLIC_BUILD_STAMP', 'abcdef0123456789');
  vi.stubGlobal('navigator', { onLine: true, sendBeacon: beacon });
  vi.stubGlobal('document', { referrer: 'https://search.example/a?private=secret#fragment' });
  vi.stubGlobal('location', { hostname: 'tools.example', pathname: '/merge-pdf/secret-later-component', search: '?file=private.pdf', hash: '#secret' });
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  beacon.mockReset();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('sends precisely seven fields, discarding every prop except a known action', () => {
  const usage = createUsage({ manifest, action: 'merge' });
  usage.page();
  usage.track('intake', { action: 'text', filename: 'private.pdf', bytes: 907891, content: 'account 001', e: 'other', r: 'evil.example' });
  usage.track('operation_success', { action: 'private.pdf' });
  usage.download();
  expect(beacon.mock.calls.map(([url, body]) => [url, JSON.parse(body)])).toEqual([
    ['page_view', 'merge'], ['intake', 'text'], ['operation_success', ''], ['download', 'merge'],
  ].map(([e, a]) => ['/t', { e, t: 'pdf-kit', a, p: 'merge-pdf', r: 'search.example', m: 'computer', b: 'abcdef0123456789' }]));
  expect(JSON.stringify(beacon.mock.calls)).not.toMatch(/private|907891|account|secret/);
  expect(matchMedia).toHaveBeenCalledWith('(max-width: 640px)');
});

it('uses the latest selected action and the phone breakpoint, with dev as the missing build stamp', () => {
  vi.stubEnv('PUBLIC_BUILD_STAMP', '');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  let action = 'merge'; const usage = createUsage({ manifest, action: () => action });
  usage.track('intake'); action = 'text'; usage.download();
  expect(JSON.parse(beacon.mock.calls[0]![1])).toMatchObject({ a: 'merge', m: 'phone', b: 'dev' });
  expect(JSON.parse(beacon.mock.calls[1]![1])).toMatchObject({ a: 'text' });
});

it.each([
  { manifest: statementManifest, action: 'statement', slug: 'bank-pdf-to-excel', filename: 'cedar-private-7b4f2.pdf' },
  { manifest: statementManifest, action: 'statement', slug: 'guides', filename: 'cedar-private-7b4f2.pdf' },
  { manifest: imageManifest, action: 'remove-details', slug: 'remove-photo-location', filename: 'cedar-private-8f2d4.jpg' },
])('keeps public catalog values independent of file metadata on $slug', ({ manifest, action, slug, filename }) => {
  vi.stubGlobal('location', { hostname: 'tools.example', pathname: `/${slug}/` });
  const usage = createUsage({ manifest, action });
  usage.page();
  usage.track('intake', { action, filename, bytes: 907891 });
  usage.track('operation_success', { action, filename, bytes: 907891 });
  usage.download();
  expect(beacon.mock.calls.map(([url, body]) => [url, JSON.parse(body)])).toEqual(
    ['page_view', 'intake', 'operation_success', 'download'].map(e => ['/t', {
      e, t: manifest.id, a: action, p: slug, r: 'search.example', m: 'computer', b: 'abcdef0123456789',
    }]),
  );
  const sent = JSON.stringify(beacon.mock.calls);
  expect(sent).not.toContain(filename.replace(/\.[^.]+$/, ''));
  expect(sent).not.toContain('907891');
});

it.each(['', 'https://tools.example/other', 'not a URL', 'file:///secret', 'https://198.51.100.1/secret'])('omits non-external-site referrer %s', referrer => {
  vi.stubGlobal('document', { referrer });
  vi.stubGlobal('location', { hostname: 'tools.example', pathname: '/' });
  createUsage().page();
  expect(JSON.parse(beacon.mock.calls[0]![1])).toMatchObject({ t: '', a: '', p: '', r: '' });
});

describe('privacy and environment gates', () => {
  it.each(['gpc', 'dnt', 'offline', 'dev', 'test', 'vitest'])('sends nothing under %s, across every event', gate => {
    if (gate === 'gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
    if (gate === 'dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' });
    if (gate === 'offline') Object.defineProperty(navigator, 'onLine', { value: false });
    if (gate === 'dev') vi.stubEnv('DEV', true);
    if (gate === 'test') vi.stubEnv('MODE', 'test');
    if (gate === 'vitest') vi.stubEnv('VITEST', 'true');
    const usage = createUsage({ manifest });
    usage.page(); usage.download();
    for (const event of usageEvents) if (event !== 'page_view' && event !== 'download') usage.track(event);
    expect(beacon).not.toHaveBeenCalled();
  });
  it('checks privacy signals again at send time', () => {
    const usage = createUsage({ manifest }); usage.page();
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
    usage.track('intake'); usage.download();
    expect(beacon).toHaveBeenCalledOnce();
  });
});

it('never throws, awaits, retries or falls back when the browser refuses a beacon', () => {
  const usage = createUsage({ manifest, action: 'merge' });
  beacon.mockImplementation(() => { throw new Error('denied'); });
  expect(usage.page()).toBeUndefined(); expect(usage.download()).toBeUndefined(); expect(usage.track('intake')).toBeUndefined();
  vi.stubGlobal('navigator', undefined);
  expect(usage.page()).toBeUndefined();
});

it('ignores unknown runtime event names and non-manifest action ids', () => {
  const usage = createUsage({ manifest, action: 'csv-json' });
  // @ts-expect-error The runtime must enforce the same event list as the type.
  usage.track('private.pdf');
  usage.page();
  expect(beacon).toHaveBeenCalledOnce();
  expect(JSON.parse(beacon.mock.calls[0]![1]).a).toBe('');
});

it('resolves specific intents and changed formats to catalog action ids', () => {
  expect(usageAction(pdfManifest, 'text', { mode: 'text', textFormat: 'md' }, 'text')).toBe('markdown');
  expect(usageAction(pdfManifest, 'organise', { mode: 'organise', intent: 'remove', filename: 'private.pdf' }, 'organise')).toBe('remove');
  expect(usageAction(pdfManifest, 'images', { mode: 'images', format: 'image/jpeg' }, 'images')).toBe('images');
  expect(usageAction(pdfManifest, 'preview', {}, 'text')).toBe('text');
});

it('takes only a known query action from the layout catalog context', () => {
  vi.stubGlobal('document', { body: { dataset: { usage: JSON.stringify({ manifest, action: 'merge' }) } } });
  vi.stubGlobal('location', { search: '?action=text&filename=private.pdf' });
  expect(pageUsageContext()).toEqual({ manifest, action: 'text' });
  vi.stubGlobal('location', { search: '?action=private.pdf' });
  expect(pageUsageContext()).toEqual({ manifest, action: 'merge' });
  vi.stubGlobal('document', { body: { dataset: { usage: 'malformed' } } });
  expect(pageUsageContext()).toEqual({});
});
