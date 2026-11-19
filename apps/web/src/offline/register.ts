export const offlineRouteChanged = 'zipzap:route-changed';

export function registerOffline(): void {
  const start = async () => {
    // Private browsing and embedded contexts can deny service workers.
    try {
      const workers = navigator.serviceWorker;
      if (!workers) return;
      const root = document.documentElement;
      const check = () => {
        delete root.dataset.offline;
        try { workers.controller?.postMessage({ type: 'offline:prepare', path: location.pathname }); }
        catch { /* The controller may have gone away. */ }
      };
      workers.addEventListener('message', event => {
        if (event.source === workers.controller && event.data?.type === 'offline:ready' && event.data.path === location.pathname) {
          root.dataset.offline = 'ready';
        }
      });
      workers.addEventListener('controllerchange', check);
      window.addEventListener('online', check);
      window.addEventListener('popstate', check);
      window.addEventListener(offlineRouteChanged, check);
      check();
      if (!workers.controller) await workers.register('/sw.js', { updateViaCache: 'none' });
    } catch { /* The online page works without offline storage. */ }
  };
  if (document.readyState === 'complete') void start();
  else window.addEventListener('load', () => void start(), { once: true });
}
