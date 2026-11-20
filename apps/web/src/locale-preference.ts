import { redirectTarget } from './locale-detect';
import { locales } from './locale-path';

const key = 'zz-locale';

export function rememberLocaleChoice(locale: string) {
  try { localStorage.setItem(key, locale); } catch { /* Navigation still works without storage. */ }
}

export function redirectToPreferredLocale() {
  let stored = null;
  try { stored = localStorage.getItem(key); } catch { /* The browser language still applies. */ }
  const target = redirectTarget({ path: location.pathname, search: location.search, hash: location.hash, languages: navigator.languages, stored, supported: locales });
  if (target) location.replace(target);
}
