import type { Locale as ContractLocale } from '@repo/core/contract';

// The detector also accepts Italian when supplied by a caller.
type Locale = ContractLocale | 'it';

export function pickLocale<T extends Locale>(languages: readonly string[], supported: readonly T[]): T | null {
  for (const language of languages) {
    const tag = language.toLowerCase();
    let primary = tag.split('-')[0];
    if (primary === 'zh') {
      if (tag !== 'zh' && tag !== 'zh-cn' && tag !== 'zh-sg' && !/^zh-hans(?:-|$)/.test(tag)) continue;
      if (/(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/.test(tag)) continue;
      primary = 'zh-cn';
    }
    const match = supported.find(locale => locale.toLowerCase() === primary);
    if (match) return match;
  }
  return null;
}

interface RedirectOptions {
  path: string;
  search: string;
  hash: string;
  languages: readonly string[];
  stored: string | null;
  supported: readonly Locale[];
}

export function redirectTarget({ path, search, hash, languages, stored, supported }: RedirectOptions): string | null {
  if (!path.startsWith('/') || path.startsWith('//') || /\.[^/]+\/?$/.test(path)) return null;
  if (/^\/(?:offline|en|es|fr|de|it|pt|ja|ko|zh-cn|zh-tw)(?:\/|$)/i.test(path)) return null;

  const choice = supported.find(locale => locale === stored) ?? pickLocale(languages, supported);
  return choice && choice !== 'en' ? `/${choice}${path}${search}${hash}` : null;
}
