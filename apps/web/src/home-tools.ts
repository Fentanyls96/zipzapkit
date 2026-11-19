import { resolveContent } from '@repo/core';
import type { ToolManifest, Locale } from '@repo/core/contract';
/** Only routing and choice copy is needed before a tool is selected. */
export type HomeTool = Pick<ToolManifest, 'id' | 'accepts' | 'actions'> & { title: string; menuLine: string; openGroup: string; actionLabels: Record<string, string>; actionHints: Record<string, string> };
export function homeTool(manifest: ToolManifest, locale: Locale = 'en'): HomeTool {
  const content = resolveContent(manifest, locale);
  return { id: manifest.id, accepts: manifest.accepts, actions: manifest.actions, actionLabels: Object.fromEntries(manifest.actions.map(action => [action.id, content.ui[`action.${action.id}`]!])), actionHints: Object.fromEntries(manifest.actions.map(action => [action.id, content.ui[`actionHint.${action.id}`] ?? ''])), title: content.title, menuLine: content.ui.menuLine ?? '', openGroup: content.ui.openGroup! };
}
