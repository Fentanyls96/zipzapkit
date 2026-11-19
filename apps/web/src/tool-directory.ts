import { resolveContent } from '@repo/core';
import type { Locale, ToolManifest } from '@repo/core/contract';
import { translations } from './i18n';
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const path = (slug: string, locale: Locale) => `/${locale === 'en' ? '' : `${locale}/`}${slug}/`;

/** The header and home inventory use the same build-time data and renderer. */
export function renderToolDirectory(manifests: readonly ToolManifest[], locale: Locale = 'en', currentPath = ''): string {
  const {messages:m} = translations(locale);
  const link = (href: string, title: string, attributes = '') =>
    `<a href="${escape(href)}"${href === currentPath ? ' aria-current="page"' : ''}${attributes}>${escape(title)}</a>`;
  return Object.entries(m.categories).flatMap(([category, label]) => {
    const tools = manifests.filter(tool => tool.category === category);
    if (!tools.length) return [];
    const entries = tools.map(tool => {
      const content = resolveContent(tool, locale), line = content.ui.menuLine;
      if (!line || locale === 'en' && line.trim().split(/\s+/).length > 5) throw new Error(`Invalid menuLine: ${tool.id}`);
      const children = tool.actions.length ? [...tool.actions].sort((a,b) => a.rank-b.rank).map(action => {
        const preset = tool.presets.find(preset => preset.id === action.presetId);
        const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(action.params).map(([key,value]) => [key,String(value)])), action: action.id });
        const href = preset ? path(preset.slug, preset.content[locale] ? locale : 'en') : `${path(tool.id,locale)}?${query}`;
        const hint=content.ui[`actionHint.${action.id}`];
        return `<li><a href="${escape(href)}"${href === currentPath ? ' aria-current="page"' : ''}><span class="item-name">${escape(content.ui[`action.${action.id}`]!)}</span>${hint ? `<span class="item-hint">${escape(hint)}</span>` : ''}</a></li>`;
      }) : tool.presets.filter(preset => preset.content[locale]).map(preset => `<li>${link(path(preset.slug,locale),resolveContent(tool,locale,preset).title)}</li>`);
      const badge=content.ui.menuBadge, kind=({PDF:'pdf',IMG:'image',XLS:'table',DOC:'doc',ZIP:'zip'} as Record<string,string>)[badge ?? ''] ?? 'other';
      return `<li class="directory-tool">${badge ? `<span class="type-badge type-${kind}" aria-hidden="true">${escape(badge)}</span>` : ''}${link(path(tool.id,locale),content.title,` class="tool-name" data-testid="tool-${escape(tool.id)}"`)}<p>${escape(line)}</p>${children.length ? `<ul class="directory-presets">${children.join('')}</ul>` : ''}</li>`;
    });
    return [`<section class="directory-category" data-category="${category}"><h3>${escape(label)}</h3><ul class="directory-tools${tools.length > 8 ? ' scrolls' : ''}">${entries.join('')}</ul></section>`];
  }).join('');
}
