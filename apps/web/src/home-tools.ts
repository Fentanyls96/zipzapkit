import { resolveContent } from '@repo/core';
import type { ToolManifest } from '@repo/core/contract';
/** Only routing and choice copy is needed before a tool is selected. */
export type HomeTool = Pick<ToolManifest, 'id' | 'accepts' | 'actions'> & { title: string; openGroup: string; actionLabels: Record<string, string>; actionHints: Record<string, string> };
export function homeTool(manifest: ToolManifest): HomeTool {
  const content = resolveContent(manifest, 'en');
  return { id: manifest.id, accepts: manifest.accepts, actions: manifest.actions, actionLabels: Object.fromEntries(manifest.actions.map(action => [action.id, content.ui[`action.${action.id}`]!])), actionHints: Object.fromEntries(manifest.actions.map(action => [action.id, content.ui[`actionHint.${action.id}`] ?? ''])), title: content.title, openGroup: content.ui.openGroup! };
}
