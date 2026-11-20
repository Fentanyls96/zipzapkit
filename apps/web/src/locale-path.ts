import type { Locale } from '@repo/core/contract';
export const locales: readonly Locale[] = ['en', 'es', 'fr', 'de', 'pt', 'it', 'ja', 'zh-CN'];
export const languageNames: Partial<Record<string, string>> = { en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', pt: 'Português', it: 'Italiano', ja: '日本語', 'zh-CN': '简体中文' };
export function localePath(locale: Locale, path: string): string {
  return locale === 'en' ? path : `/${locale}${path.startsWith('/') ? path : `/${path}`}`;
}
export function unlocalizedPath(path: string): string {
  const prefix = path.split('/')[1];
  return locales.some(locale => locale !== 'en' && locale === prefix) ? path.slice(prefix!.length + 1) || '/' : path;
}

export const languageName = (locale: Locale) => languageNames[locale] ?? new Intl.DisplayNames(locale, {type:'language'}).of(locale);
export function openGraphLocale(locale: Locale): string {
  const tag=new Intl.Locale(locale).maximize();
  return `${tag.language}_${tag.region}`;
}
