import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/t';

const valid = { e: 'intake', t: 'pdf-kit', a: 'merge', p: 'merge-pdf', r: 'search.example', m: 'computer', b: 'abcdef0123456789' };
function context(body: unknown = valid, method = 'POST', raw = false) {
  const request = new Request('https://tools.example/t', { method, ...(!['GET', 'HEAD'].includes(method) ? { body: raw ? String(body) : JSON.stringify(body) } : {}) });
  Object.defineProperty(request, 'cf', { value: { country: 'KZ' } });
  return { request, env: { EVENTS: { writeDataPoint: vi.fn() } } };
}

it('records exactly the specified columns and country, setting no cookie', async () => {
  const ctx = context();
  const getHeader = ctx.request.headers.get.bind(ctx.request.headers);
  vi.spyOn(ctx.request.headers, 'get').mockImplementation(name => {
    expect(name.toLowerCase()).toBe('content-length'); return getHeader(name);
  });
  const response = await onRequest(ctx);
  expect(response.status).toBe(204); expect(await response.text()).toBe('');
  expect(response.headers.get('x-recorded')).toBe('1'); expect(response.headers.get('set-cookie')).toBeNull();
  expect(ctx.env.EVENTS.writeDataPoint).toHaveBeenCalledExactlyOnceWith({ indexes: ['intake'], blobs: ['intake', 'pdf-kit', 'merge', 'merge-pdf', 'search.example', 'computer', 'KZ', 'abcdef0123456789'], doubles: [1] });
});

it('accepts a missing binding and country without claiming to record', async () => {
  const request = new Request('https://tools.example/t', { method: 'POST', body: JSON.stringify({ ...valid, t: '', a: '', p: '', r: '', b: 'dev', m: 'phone' }) });
  const response = await onRequest({ request, env: {} });
  expect(response.status).toBe(204); expect(response.headers.get('x-recorded')).toBe('0');
});

it('truncates a valid long hostname to 80 characters after validation', async () => {
  const r = `${'a'.repeat(60)}.${'b'.repeat(60)}.example`;
  const ctx = context({ ...valid, r });
  expect((await onRequest(ctx)).status).toBe(204);
  expect(ctx.env.EVENTS.writeDataPoint.mock.calls[0]![0].blobs[4]).toBe(r.slice(0, 80));
});

it.each(['page_view', 'intake', 'operation_success', 'operation_failure', 'pipe', 'paywall_shown', 'checkout_completed', 'download'])('accepts event %s', async e => {
  expect((await onRequest(context({ ...valid, e }))).status).toBe(204);
});

const invalid: [string, unknown][] = [
  ['unknown event', { ...valid, e: 'private.pdf' }], ['unknown tool', { ...valid, t: 'other' }],
  ['unknown action', { ...valid, a: 'not-an-action' }], ['unknown page', { ...valid, p: 'not-a-page' }],
  ['extra prop', { ...valid, filename: 'private.pdf' }], ['array', [valid]], ['null', null], ['string', 'x'],
  ['bad device', { ...valid, m: 'tablet' }], ['bad stamp', { ...valid, b: 'private.pdf' }],
  ['referrer URL', { ...valid, r: 'https://search.example/path' }], ['referrer path', { ...valid, r: 'search.example/path' }],
  ['referrer query', { ...valid, r: 'search.example?user=1' }], ['referrer port', { ...valid, r: 'search.example:80' }],
  ['IP address', { ...valid, r: '198.51.100.1' }], ['long label', { ...valid, r: 'a'.repeat(64) + '.example' }],
  ['empty hostname label', { ...valid, r: 'a..example' }], ['hostname dash', { ...valid, r: '-a.example' }],
  ...Object.keys(valid).map(key => [`missing ${key}`, Object.fromEntries(Object.entries(valid).filter(([field]) => field !== key))] as [string, unknown]),
  ...Object.keys(valid).map(key => [`non-string ${key}`, { ...valid, [key]: 1 }] as [string, unknown]),
];
describe('validation table', () => {
  it.each(invalid)('rejects %s', async (_label, body) => {
    const ctx = context(body); expect((await onRequest(ctx)).status).toBe(400); expect(ctx.env.EVENTS.writeDataPoint).not.toHaveBeenCalled();
  });
  it.each(['', '{', '{"e":undefined}', ' '.repeat(601), JSON.stringify({ ...valid, r: '字'.repeat(200) })])('rejects malformed or oversized raw body', async raw => {
    const ctx = context(raw, 'POST', true); expect((await onRequest(ctx)).status).toBe(400); expect(ctx.env.EVENTS.writeDataPoint).not.toHaveBeenCalled();
  });
  it.each(['GET', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])('rejects %s with 405', async method => {
    const ctx = context(valid, method); const response = await onRequest(ctx);
    expect(response.status).toBe(405); expect(response.headers.get('allow')).toBe('POST'); expect(ctx.env.EVENTS.writeDataPoint).not.toHaveBeenCalled();
  });
  it('limits a streamed body without Content-Length before JSON parsing', async () => {
    const request = new Request('https://tools.example/t', { method: 'POST', body: new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(400)); controller.enqueue(new Uint8Array(201)); controller.close(); } }), duplex: 'half' } as RequestInit);
    const writeDataPoint = vi.fn(); expect((await onRequest({ request, env: { EVENTS: { writeDataPoint } } })).status).toBe(400); expect(writeDataPoint).not.toHaveBeenCalled();
  });
  it('rejects oversized Content-Length even when the body is small', async () => {
    const ctx = context(); ctx.request.headers.set('content-length', '601');
    expect((await onRequest(ctx)).status).toBe(400); expect(ctx.env.EVENTS.writeDataPoint).not.toHaveBeenCalled();
  });
});
