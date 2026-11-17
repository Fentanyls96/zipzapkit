import type { ActionSpec, JsonValue, PresetSpec, ToolManifest } from '@repo/core/contract';

/** Only explicit preset/query intent selects an action; schema defaults never do. */
export function preselectedAction(manifest: ToolManifest, preset: PresetSpec | null | undefined, params: Record<string, JsonValue>, query: URLSearchParams): ActionSpec | undefined {
  const actionId = query.get('action');
  if (actionId) return manifest.actions.find(action => action.id === actionId);
  const explicit = { ...preset?.params, ...params };
  for (const key of ['mode', 'intent', 'format']) if (query.has(key)) explicit[key] = query.get(key)!;
  if (!Object.keys(explicit).length) return;
  // Non-action options (quality, size, etc.) must not accidentally select an action.
  if (!preset && !('mode' in explicit)) return;
  const candidates = manifest.actions.filter(action => Object.entries(action.params).every(([key, value]) =>
    // An action's default output format may be overridden by a preset (PDF to JPG).
    key === 'format' && action.operation !== 'word' || explicit[key] === value
  ));
  const named = candidates.find(action => action.presetId === preset?.id);
  if (named) return named;
  // Prefer the more specific action (extract/remove) over its base operation.
  return candidates.sort((a,b) => Object.keys(b.params).length - Object.keys(a.params).length || a.rank - b.rank)[0];
}
