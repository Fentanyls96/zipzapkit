import { formatFileSize, resolveContent } from '@repo/core';
import type { ArtifactRef, Locale, ToolContent, ToolManifest } from '@repo/core/contract';
import type { ToolRoute } from './catalog';
import { englishCopy, type ShellCopy } from './locale-copy';
import { localePath } from './locale-path';
const {messages:m, discovery:d} = englishCopy;

export interface SiteIdentity { name: string; url: string; supportEmail: string; operator: string }
export interface DiscoverySku { id: string; nameKey: string; features: readonly string[]; priceMinor: number; currency: string; durationSeconds: number }
export interface DiscoveryPayment { configured: boolean; skus: readonly DiscoverySku[] }
export const entityDefinition = (site: SiteIdentity) => d.entity.replace('{name}', site.name);
export const pageUrl = (slug: string, site: SiteIdentity) => `${site.url}/${slug ? `${slug}/` : ''}`;

export function processingRows(manifest: ToolManifest, locale: Locale = 'en', d = englishCopy.discovery) {
  const content = resolveContent(manifest, locale);
  return [
    { label: d.processing, local: manifest.network === 'optional-cloud' ? d.optionalCloud : d.local, remote: d.remote },
    { label: d.uploads, local: manifest.network === 'optional-cloud' ? d.optInUpload : d.noUpload, remote: d.upload },
    { label: d.offline, local: manifest.network === 'none' ? d.offlineYes : manifest.network === 'assets-only' ? d.offlineAssets : d.offlineCloud, remote: d.offlineRemote },
    ...(content.ui.accountRequirement ? [{ label: d.account, local: content.ui.accountRequirement, remote: d.varies }] : []),
    ...(content.ui.browserStorage ? [{ label: d.storage, local: content.ui.browserStorage, remote: d.varies }] : []),
  ];
}

/** Match actual output artifacts, not extensions or advertised operation names. */
export function acceptingTools(sourceId: string, outputs: readonly ArtifactRef[], manifests: readonly ToolManifest[]) {
  return manifests.filter(manifest => manifest.id !== sourceId && outputs.some(output => (manifest.accepts.types.includes(output.type) || manifest.accepts.types.includes('*')) && output.bytes <= manifest.accepts.maxBytes) && manifest.accepts.maxFiles > 0);
}
export function relatedTools(manifest: ToolManifest, manifests: readonly ToolManifest[]) {
  return manifest.related.flatMap(id => manifests.find(tool => tool.id === id) ?? []);
}
export function localizedToolPath(manifest: ToolManifest, locale: Locale) {
  return `/${locale !== 'en' && manifest.content[locale] ? `${locale}/` : ''}${manifest.id}/`;
}
export function alternateLinks(route: ToolRoute, routes: readonly ToolRoute[], site: SiteIdentity) {
  const siblings = routes.filter(candidate => candidate.manifest.id === route.manifest.id && candidate.preset?.id === route.preset?.id);
  const english = siblings.find(candidate => candidate.locale === 'en');
  return [...siblings.map(candidate => ({ locale: candidate.locale as string, href: pageUrl(candidate.slug, site) })),
    ...(english ? [{ locale: 'x-default', href: pageUrl(english.slug, site) }] : [])];
}
export function paidSkus(manifest: ToolManifest, payment: DiscoveryPayment) {
  // Zero-price fake-provider placeholders are not paid offers.
  return payment.configured ? payment.skus.filter(sku => sku.priceMinor > 0 && manifest.features.some(feature => feature.tier === 'paid' && sku.features.includes(feature.id))) : [];
}
export function identityGraph(site: SiteIdentity, locale: Locale = 'en') {
  return [
    { '@type': 'Organization', '@id': `${site.url}/#organization`, name: site.name, url: `${site.url}/`, email: site.supportEmail },
    { '@type': 'WebSite', inLanguage: locale, '@id': `${site.url}/#website`, name: site.name, url: `${site.url}/`, publisher: { '@id': `${site.url}/#organization` } },
  ];
}
export function toolGraph(route: ToolRoute, content: ToolContent, site: SiteIdentity, payment: DiscoveryPayment, copy: ShellCopy = englishCopy) {
  const {messages:m, discovery:d} = copy;
  const url = pageUrl(route.slug, site), app = `${url}#software`, page = `${url}#page`;
  const crumbs = [{ name: m.home, item: `${site.url}${localePath(route.locale, '/')}` }, ...(route.preset ? [{ name: resolveContent(route.manifest, route.locale).title, item: `${site.url}${localizedToolPath(route.manifest, route.locale)}` }] : []), { name: content.title, item: url }];
  return { '@context': 'https://schema.org', '@graph': [
    ...identityGraph(site, route.locale),
    { '@type': 'SoftwareApplication', inLanguage: route.locale, '@id': app, name: content.title, description: content.answer, url,
      applicationCategory: m.categories[route.manifest.category], operatingSystem: m.webBrowser, featureList: [...new Set([...content.featureList, ...route.manifest.actions.map(action => content.ui[`action.${action.id}`]!)])],
      publisher: { '@id': `${site.url}/#organization` }, isPartOf: { '@id': `${site.url}/#website` }, mainEntityOfPage: { '@id': page },
      offers: [
        { '@type': 'Offer', '@id': `${url}#free`, price: '0', priceCurrency: 'USD', description: d.free, seller: { '@id': `${site.url}/#organization` }, itemOffered: { '@id': app } },
        ...paidSkus(route.manifest, payment).map(sku => ({ '@type': 'Offer', '@id': `${url}#${sku.id}`, sku: sku.id, price: (sku.priceMinor / 100).toFixed(2), priceCurrency: sku.currency, seller: { '@id': `${site.url}/#organization` }, itemOffered: { '@id': app } })),
      ],
    },
    { '@type': 'FAQPage', inLanguage: route.locale, '@id': page, url, name: content.title, isPartOf: { '@id': `${site.url}/#website` }, about: { '@id': app }, breadcrumb: { '@id': `${url}#breadcrumbs` },
      mainEntity: content.faq.map((faq, index) => ({ '@type': 'Question', '@id': `${url}#question-${index + 1}`, name: faq.q, acceptedAnswer: { '@type': 'Answer', text: faq.a } })),
    },
    { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumbs`, itemListElement: crumbs.map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, ...crumb })) },
  ] };
}
export function limitsText(manifest: ToolManifest) {
  const content = resolveContent(manifest, 'en');
  const format = (type: string) => {
    const name = content.ui[type] ?? content.paramLabels[type];
    if (!name) throw new Error(`Missing public format label for ${manifest.id}: ${type}`);
    return `${name} (${type})`;
  };
  const outputs = [...new Set(manifest.operations.flatMap(operation => operation.output))].filter(type => !/^application\/x-/.test(type));
  return [
    `${d.inputs}: ${manifest.accepts.types.map(format).join(', ')}. ${d.unsupportedInputs}`,
    `${d.extensions}: ${manifest.accepts.extensions.join(', ')}`,
    `${d.outputs}: ${outputs.map(format).join(', ')}.`,
    `${d.maxFiles}: ${manifest.accepts.maxFiles}`,
    `${d.maxBytes}: ${formatFileSize(manifest.accepts.maxBytes)} per file.`,
    ...Object.keys(manifest.freeLimits).map(key => content.limitLabels[key]!),
    `${d.capabilities}: ${manifest.requires.join(', ') || d.noCapabilities}`,
  ];
}
export function llmsText(manifests: readonly ToolManifest[], site: SiteIdentity, payment: DiscoveryPayment, legal: readonly { slug: string; title: string }[], full = false) {
  return [
    `# ${site.name}`, entityDefinition(site), site.operator, `${d.contact}: ${site.supportEmail}`, `${d.about}: ${pageUrl('about', site)}`,
    ...manifests.map(manifest => {
      const content = resolveContent(manifest, 'en');
      const offers = paidSkus(manifest, payment);
      return [
        `## ${content.title}`, pageUrl(manifest.id, site), content.description,
        `### ${d.actions}`,
        ...manifest.actions.map(action => `${content.ui[`action.${action.id}`]}: ${pageUrl(manifest.presets.find(preset => preset.id === action.presetId)?.slug ?? manifest.id, site)}${action.presetId ? '' : `?${new URLSearchParams({...Object.fromEntries(Object.entries(action.params).map(([key,value])=>[key,String(value)])),action:action.id})}`}\n${action.accepts.join(', ')}; ${action.minFiles}–${action.maxFiles} files; ${action.operation}; ${JSON.stringify(action.params)}`),
        ...(manifest.presets.length ? [`### ${d.presets}`, ...manifest.presets.filter(preset=>preset.content.en).map(preset=>{const copy=resolveContent(manifest,'en',preset);return `[${copy.title}](${pageUrl(preset.slug,site)}): ${copy.description}`;})] : []),
        ...(full ? [content.answer, `### ${d.features}`, ...content.featureList] : []),
        ...limitsText(manifest), ...processingRows(manifest).map(row => `${row.label}: ${row.local}`),
        d.browserDependent,
        ...(offers.length ? [`### ${d.pricing}`, d.free, ...offers.map(sku => `${m.skuNames[sku.nameKey as keyof typeof m.skuNames] ?? sku.id}: ${sku.currency} ${(sku.priceMinor / 100).toFixed(2)}; ${sku.durationSeconds} seconds; ${sku.features.filter(id => manifest.features.some(feature => feature.id === id)).map(id => content.featureLabels[id]).join(', ')}`)] : []),
        ...(full ? [`### ${d.limitations}`, ...limitsText(manifest), ...content.faq.filter(faq => /\b(?:not|cannot|only|limited|limits|lose|first frame|need review)\b/i.test(faq.a)).map(faq => faq.a), ...content.faq.map(faq => `### ${faq.q}\n${faq.a}`),
          ...(manifest.benchmarks.length ? [`### ${d.benchmarks}`, ...manifest.benchmarks.map(row => `${row.label}: ${formatFileSize(row.inputBytes)}; median ${row.medianMs} ms; runs ${row.runs}; ${row.device}; ${row.measuredAt}`)] : []),
        ] : []),
      ].join('\n\n');
    }),
    `## ${d.legal}`, ...legal.map(page => `- [${page.title}](${pageUrl(page.slug, site)})`),
  ].join('\n\n') + '\n';
}
