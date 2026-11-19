import type { Locale } from '@repo/core/contract';
import { localePath, unlocalizedPath } from './locale-path';
import { offlineRouteChanged } from './offline/register';
export function reloadPage() { window.location.reload(); }
/** Inline tool handoffs keep the footer on the page now shown. */
export function syncLanguageLinks() {
  const path=unlocalizedPath(location.pathname);
  for(const link of document.querySelectorAll<HTMLAnchorElement>('[data-language-links] a[data-locale]'))link.href=localePath(link.dataset.locale as Locale,path);
  for(const link of document.querySelectorAll<HTMLLinkElement>('link[rel=alternate][hreflang]')) {
    const locale=link.hreflang === 'x-default' ? 'en' : link.hreflang as Locale;
    link.href=new URL(localePath(locale,path),link.href).href;
  }
  window.dispatchEvent(new Event(offlineRouteChanged));
}
