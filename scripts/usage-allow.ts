import type { ToolManifest } from '../packages/core/src/contract';
import { routesFor } from '../apps/web/src/catalog';

/** Build data only; importing this never imports an engine or workspace. */
export function usageAllowList(manifests: readonly ToolManifest[], guides: readonly { slug: string }[], staticSlugs: readonly string[]) {
  const unique = (values: string[]) => [...new Set(['', ...values])].sort();
  const slugs = [...routesFor(manifests).map(route => route.slug), ...staticSlugs, 'guides', ...guides.map(guide => guide.slug), ...guides.map(guide => `guides/${guide.slug}`)];
  return {
    tools: unique(manifests.map(manifest => manifest.id)),
    actions: unique(manifests.flatMap(manifest => manifest.actions.map(action => action.id))),
    pages: unique(slugs.flatMap(slug => [slug, slug.split('/')[0]!])),
  };
}
