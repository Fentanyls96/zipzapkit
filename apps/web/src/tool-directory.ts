import { resolveContent } from '@repo/core';
import type { Locale, ToolManifest } from '@repo/core/contract';
import { translations } from './i18n';
import { kindOrder, leadActions, leadCount, startHere } from './directory-picks';
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const path = (slug: string, locale: Locale) => `/${locale === 'en' ? '' : `${locale}/`}${slug}/`;
/** The "Start here" row: each page's action name where it has one, otherwise its page title. */
export function startHereLinks(routes: readonly { slug: string; locale: Locale; manifest: ToolManifest; preset: ToolManifest['presets'][number] | null }[], locale: Locale = 'en') {
  return startHere.map(slug => {
    const route = routes.find(route => route.slug === (locale === 'en' ? slug : `${locale}/${slug}`) && route.locale === locale);
    if (!route) throw new Error(`Unknown start page: ${slug}`);
    const action = route.preset && route.manifest.actions.find(action => action.presetId === route.preset!.id);
    const content = resolveContent(route.manifest, locale, route.preset);
    return { href: path(slug, locale), title: (action && content.ui[`action.${action.id}`]) || content.title };
  });
}
const kindRank =(id: string) => { const index = kindOrder.indexOf(id); return index < 0 ? kindOrder.length : index; };

/**
 * The header and home inventory use the same build-time data and renderer. One entry per tool kind: badge, name
 * (the kind's page), its line, the action count, then its actions: the lead ones first and the rest inside a closed
 * "All N" disclosure, so every link is in the HTML. CSS lays this out as cards on the home page and as two panes in
 * the menu; the outer disclosure is the phone accordion.
 */
export function renderToolDirectory(manifests: readonly ToolManifest[], locale: Locale = 'en', currentPath = ''): string {
  const {messages:m} = translations(locale);
  const link = (href: string, title: string, attributes = '') =>
    `<a href="${escape(href)}"${href === currentPath ? ' aria-current="page"' : ''}${attributes}>${escape(title)}</a>`;
  return Object.entries(m.categories).flatMap(([category, label]) => {
    const tools = manifests.map((tool, index) => ({ tool, index })).filter(({ tool }) => tool.category === category)
      .sort((a, b) => kindRank(a.tool.id) - kindRank(b.tool.id) || a.index - b.index).map(({ tool }) => tool);
    if (!tools.length) return [];
    const entries = tools.map(tool => {
      const content = resolveContent(tool, locale), line = content.ui.menuLine;
      if (!line || locale === 'en' && line.trim().split(/\s+/).length > 5) throw new Error(`Invalid menuLine: ${tool.id}`);
      const lead = leadActions[tool.id] ?? [], order = (id: string) => { const index = lead.indexOf(id); return index < 0 ? lead.length : index; };
      const children = tool.actions.length ? [...tool.actions].sort((a,b) => order(a.id)-order(b.id) || a.rank-b.rank).map(action => {
        const preset = tool.presets.find(preset => preset.id === action.presetId);
        const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(action.params).map(([key,value]) => [key,String(value)])), action: action.id });
        const href = preset ? path(preset.slug, preset.content[locale] ? locale : 'en') : `${path(tool.id,locale)}?${query}`;
        const hint=content.ui[`actionHint.${action.id}`];
        return `<li><a href="${escape(href)}"${href === currentPath ? ' aria-current="page"' : ''}><span class="item-name">${escape(content.ui[`action.${action.id}`]!)}</span>${hint ? `<span class="item-hint">${escape(hint)}</span>` : ''}</a></li>`;
      }) : tool.presets.filter(preset => preset.content[locale]).map(preset => `<li>${link(path(preset.slug,locale),resolveContent(tool,locale,preset).title)}</li>`);
      const badge=content.ui.menuBadge, kind=({PDF:'pdf',IMG:'image',XLS:'table',DOC:'doc',ZIP:'zip'} as Record<string,string>)[badge ?? ''] ?? 'other';
      const count = String(children.length), shown = children.slice(0, leadCount), rest = children.slice(leadCount);
      const actions = children.length ? `<span class="tool-count" aria-hidden="true">${count}</span><details class="tool-actions" open><summary><span class="sr-only">${escape((children.length === 1 ? m.kindActionsOne : m.kindActions).replace('{n}', count))}</span></summary>`
        + `<p class="pane-head" aria-hidden="true"><span class="pane-title">${escape(content.title)}</span><span class="pane-line">${escape(line)}</span></p>`
        + `<ul class="directory-presets">${shown.join('')}</ul>`
        + (rest.length ? `<details class="directory-more"><summary>${escape(m.allActions.replace('{n}', count))}</summary><ul class="directory-presets">${rest.join('')}</ul></details>` : '')
        + '</details>' : '';
      return `<li class="directory-tool">${badge ? `<span class="type-badge type-${kind}" aria-hidden="true">${escape(badge)}</span>` : ''}${link(path(tool.id,locale),content.title,` class="tool-name" data-testid="tool-${escape(tool.id)}"`)}<p>${escape(line)}</p>${actions}</li>`;
    });
    return [`<section class="directory-category" data-category="${category}"><h3>${escape(label)}</h3><ul class="directory-tools${tools.length > 8 ? ' scrolls' : ''}">${entries.join('')}</ul></section>`];
  }).join('');
}
