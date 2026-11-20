const key = 'zz-locale';

export function readLocaleChoice(): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function rememberLocaleChoice(locale: string) {
  try { localStorage.setItem(key, locale); } catch { /* Navigation still works without storage. */ }
}
