interface Turnstile {
  render(element: HTMLElement, options: { sitekey: string; action: string; callback(token: string): void; 'error-callback'(): void; 'expired-callback'(): void }): string;
  remove(id: string): void;
}
declare global { interface Window { turnstile?: Turnstile } }
let loading: Promise<Turnstile> | undefined;
function load(): Promise<Turnstile> {
  return loading ??= new Promise((resolve, reject) => {
    if (window.turnstile) { resolve(window.turnstile); return; }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    const timeout = setTimeout(() => { script.remove(); loading = undefined; reject(new Error('human-check-failed')); }, 15000);
    script.onload = () => { clearTimeout(timeout); if (window.turnstile) resolve(window.turnstile); else { loading = undefined; reject(new Error('human-check-failed')); } };
    script.onerror = () => { clearTimeout(timeout); script.remove(); loading = undefined; reject(new Error('human-check-failed')); };
    document.head.append(script);
  });
}
export async function mountTurnstile(element: HTMLElement, siteKey: string, success: (token: string) => void, failure: () => void): Promise<() => void> {
  const widget = await load();
  const id = widget.render(element, { sitekey: siteKey, action: 'checkout', callback: success, 'error-callback': failure, 'expired-callback': failure });
  return () => widget.remove(id);
}
