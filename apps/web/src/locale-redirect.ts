import { redirectTarget } from './locale-detect';
import { locales } from './locale-path';
import { readLocaleChoice } from './locale-preference';

// A fallback document can be served at the originally requested page URL.
if (!document.documentElement.hasAttribute('data-skip-locale-redirect')) {
  const { pathname: path, search, hash } = location;
  const target = redirectTarget({ path, search, hash, languages: navigator.languages, stored: readLocaleChoice(), supported: locales });
  if (target) location.replace(target);
}
