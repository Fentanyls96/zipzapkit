import type { Telemetry, TelemetryEvent, ToolManifest } from '@repo/core/contract';

export const usageEvents = ['page_view', 'intake', 'operation_success', 'operation_failure', 'pipe', 'paywall_shown', 'checkout_completed', 'download'] as const;
type UsageEvent = (typeof usageEvents)[number];
export interface UsageContext {
  manifest?: Pick<ToolManifest, 'id'> & { actions: readonly { id: string }[] };
  action?: string | (() => string);
}

/** The layout writes only public catalog data here, never workspace state. */
export function pageUsageContext(): UsageContext {
  try {
    const context = JSON.parse(document.body.dataset.usage ?? '{}') as UsageContext;
    const action = new URLSearchParams(location.search).get('action');
    if (action && context.manifest?.actions.some(item => item.id === action)) context.action = action;
    return context;
  } catch { return {}; }
}

/** Resolve a public action id, including more specific intents sharing an operation. */
export function usageAction(manifest: Pick<ToolManifest, 'actions'>, operation: string, params: Record<string, unknown>, previous: string): string {
  const actions = manifest.actions.filter(action => action.operation === operation);
  const matches = actions.filter(action => Object.entries(action.params).every(([key,value]) => params[key] === value)).sort((a,b) => Object.keys(b.params).length - Object.keys(a.params).length);
  const specificity = matches[0] && Object.keys(matches[0].params).length;
  return matches.find(action => action.id === previous && Object.keys(action.params).length === specificity)?.id ?? matches[0]?.id ?? actions.find(action => action.id === previous)?.id ?? actions[0]?.id ?? previous;
}

/** No queue, browser storage, retries or identifiers. Every call stands alone. */
export function createUsage(context: UsageContext = {}): Telemetry & { page(): void; download(): void } {
  function send(event: UsageEvent, props?: Record<string, string | number | boolean>): void {
    try {
      if (import.meta.env.DEV || import.meta.env.MODE === 'test' || import.meta.env.VITEST) return;
      const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
      if (nav.globalPrivacyControl === true || nav.doNotTrack === '1' || nav.onLine === false) return;
      if (!usageEvents.includes(event)) return;
      const candidate = props?.action ?? (typeof context.action === 'function' ? context.action() : context.action);
      const a = typeof candidate === 'string' && context.manifest?.actions.some(action => action.id === candidate) ? candidate : '';
      let r = '';
      try {
        const referrer = new URL(document.referrer);
        if (/^https?:$/.test(referrer.protocol) && referrer.hostname !== location.hostname && !/^[\d.]+$/.test(referrer.hostname) && !referrer.hostname.includes(':')) r = referrer.hostname;
      } catch { /* An empty or invalid referrer has no referring site. */ }
      // Only the first path segment: no search, fragment or later path components.
      const p = location.pathname.split('/')[1] ?? '';
      const m = matchMedia('(max-width: 640px)').matches ? 'phone' : 'computer';
      const b = import.meta.env.PUBLIC_BUILD_STAMP || 'dev';
      navigator.sendBeacon('/t', JSON.stringify({ e: event, t: context.manifest?.id ?? '', a, p, r, m, b }));
    } catch { /* Counting must never interfere with a page or a download. */ }
  }
  return {
    track(event: TelemetryEvent, props) {
      try { if (import.meta.env.DEV) console.debug('[telemetry]', event); } catch { /* A console hook cannot interrupt a tool. */ }
      send(event, props);
    },
    page() { send('page_view'); },
    download() { send('download'); },
  };
}
