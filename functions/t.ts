import allow from './_allow.json';

const events = new Set(['page_view', 'intake', 'operation_success', 'operation_failure', 'pipe', 'paywall_shown', 'checkout_completed', 'download']);
const fields = ['e', 't', 'a', 'p', 'r', 'm', 'b'];
const tools = new Set(allow.tools), actions = new Set(allow.actions), pages = new Set(allow.pages);
type Point = { indexes: string[]; blobs: string[]; doubles: number[] };
interface Context {
  request: Request & { cf?: { country?: string } };
  env: { EVENTS?: { writeDataPoint(point: Point): void } };
}

function hostname(value: string): boolean {
  if (value === '') return true;
  if (value.length > 253 || /^[\d.]+$/.test(value)) return false;
  return value.split('.').every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label));
}

/** Bounded streaming read also limits requests without a Content-Length. */
async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > 600) throw new Error();
  const reader = request.body?.getReader();
  if (!reader) throw new Error();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 600) { void reader.cancel().catch(() => {}); throw new Error(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export async function onRequest(context: Context): Promise<Response> {
  if (context.request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  let body: Record<string, string>;
  try {
    const value = await readBody(context.request);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    body = value as Record<string, string>;
    if (Object.keys(body).length !== fields.length || !fields.every(key => Object.hasOwn(body, key) && typeof body[key] === 'string')) throw new Error();
    const { e, t, a, p, r, m, b } = body;
    if (!events.has(e!) || !tools.has(t!) || !actions.has(a!) || !pages.has(p!) || !hostname(r!) || !['phone', 'computer'].includes(m!) || !/^(?:dev|[a-f\d]{7,64})$/i.test(b!)) throw new Error();
  } catch { return new Response(null, { status: 400 }); }
  const { e, t, a, p, r, m, b } = body;
  const country = context.request.cf?.country ?? '';
  context.env.EVENTS?.writeDataPoint({ indexes: [e!], blobs: [e!, t!, a!, p!, r!.slice(0, 80), m!, country, b!], doubles: [1] });
  return new Response(null, { status: 204, headers: { 'x-recorded': context.env.EVENTS ? '1' : '0' } });
}
