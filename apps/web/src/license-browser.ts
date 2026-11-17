import { paymentConfiguration, WebLicense, licenseStorage } from './license';
import { createUsage, pageUsageContext } from './usage';

export const paymentConfig = import.meta.env.PUBLIC_GATEWAY_URL && import.meta.env.PUBLIC_LICENSE_PUBLIC_KEY && import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ? paymentConfiguration({
  gatewayUrl: import.meta.env.PUBLIC_GATEWAY_URL,
  publicKey: import.meta.env.PUBLIC_LICENSE_PUBLIC_KEY,
  siteKey: import.meta.env.PUBLIC_TURNSTILE_SITE_KEY,
}) : null;
let singleton: WebLicense | undefined;
export async function mountHumanCheck(element: HTMLElement, success: (token: string) => void, failure: () => void): Promise<() => void> {
  // A compile-time guard omits the external script loader from unconfigured builds.
  if (import.meta.env.PUBLIC_GATEWAY_URL && import.meta.env.PUBLIC_LICENSE_PUBLIC_KEY && import.meta.env.PUBLIC_TURNSTILE_SITE_KEY && paymentConfig) {
    const { mountTurnstile } = await import('./turnstile');
    return mountTurnstile(element, paymentConfig.siteKey, success, failure);
  }
  throw new Error('payments-disabled');
}
export function getWebLicense(): WebLicense {
  if (!singleton) {
    // Access inside methods: denied storage must fail closed instead of breaking hydration.
    const storage = (kind: 'localStorage' | 'sessionStorage') => ({
      getItem: (key: string) => window[kind].getItem(key),
      setItem: (key: string, value: string) => window[kind].setItem(key, value),
      removeItem: (key: string) => window[kind].removeItem(key),
    });
    const license = singleton = new WebLicense({ config: paymentConfig, storage: storage('localStorage'), session: storage('sessionStorage'),
      fetch: (...args) => fetch(...args), online: () => navigator.onLine,
      onCheckoutCompleted: () => createUsage(pageUsageContext()).track('checkout_completed') });
    if (paymentConfig) {
      window.addEventListener('focus', () => { void license.wake(); });
      window.addEventListener('online', () => { void license.wake(); });
      window.addEventListener('pageshow', () => { void license.wake(); });
      window.addEventListener('storage', event => {
        if (event.key === null || event.key === licenseStorage.token || event.key === licenseStorage.install) void license.reload();
      });
      void license.start().then(() => license.wake());
    }
  }
  return singleton;
}
