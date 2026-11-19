import type { ToolManifest } from './contract.js';
import { bannedClaims, onlyLosslessOutputs } from './truth.js';

function serialisable(value: unknown, seen = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || seen.has(value)) return false;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  seen.add(value);
  const valid = Object.values(value).every(item => serialisable(item, seen));
  seen.delete(value);
  return valid;
}
/** Pass known engine codes because the v0 contract has no declared error-code field. */
export function validateManifest(manifest: ToolManifest, errorCodes: readonly string[] = [], knownToolIds: readonly string[] = [], registeredToolIds: readonly string[] = [manifest.id, ...knownToolIds]): string[] {
  const problems: string[] = [];
  if (!serialisable(manifest)) problems.push('Manifest is not JSON-serialisable');
  if (knownToolIds.includes(manifest.id)) problems.push(`Duplicate tool id: ${manifest.id}`);
  if (!Array.isArray(manifest.related)) problems.push('Missing related tool ids');
  else for (const id of manifest.related) if (!registeredToolIds.includes(id)) problems.push(`Unknown related tool id: ${id}`);
  const unique = (label: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) { if (seen.has(id)) problems.push(`Duplicate ${label} id: ${id}`); seen.add(id); }
  };
  const actions=Array.isArray(manifest.actions) ? manifest.actions : [];
  if(!Array.isArray(manifest.actions))problems.push('Missing actions');
  unique('actions',actions.map(action=>action.id));
  for (const key of [ 'operations', 'features', 'samples', 'presets', 'assets', 'dependencies'] as const) unique(key, manifest[key].map(item => 'id' in item ? item.id : item.name));
  unique('preset slug', manifest.presets.map(preset => preset.slug));
  const content = manifest.content?.['en'];
  if (!content) { problems.push('Missing en content'); return problems; }
  for (const key of ['title', 'h1', 'tagline', 'description', 'answer'] as const) if (!content[key]?.trim()) problems.push(`Missing en ${key}`);
  const checkCopy = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      for (const word of bannedClaims(value, onlyLosslessOutputs(manifest))) problems.push(`Banned word in ${path}: ${word}`);
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (key === 'answer') {
          const words = typeof child === 'string' ? child.trim().split(/\s+/).filter(Boolean).length : 0;
          // Word counts are an English editorial rule, not Japanese grammar.
          if (/\.en$/.test(path) && (words < 45 || words > 60)) problems.push(`Answer must contain 45–60 words: ${path}.${key} (${words})`);
        }
        checkCopy(child, `${path}.${key}`);
      }
    }
  };
  checkCopy(manifest.content, 'content');
  for (const preset of manifest.presets) checkCopy(preset.content, `presets.${preset.id}.content`);
  const labelled = (kind: string, id: string, labels: Record<string, string>) => { if (!labels?.[id]?.trim()) problems.push(`Missing ${kind} label: ${id}`); };
  const params = new Set(manifest.operations.flatMap(operation => Object.keys(operation.params)));
  const allowedLabels = new Set(params);
  for (const operation of manifest.operations) for (const spec of Object.values(operation.params)) {
    if (spec.type === 'enum') for (const value of spec.values) allowedLabels.add(value);
  }
  for (const id of allowedLabels) labelled('param', id, content.paramLabels);
  for (const id of Object.keys(content.paramLabels ?? {})) if (!allowedLabels.has(id)) problems.push(`Unexpected param label: ${id}; use ui`);
  if (!content.ui || Array.isArray(content.ui) || typeof content.ui !== 'object') problems.push('Missing en ui');
  for (const [locale, partial] of Object.entries(manifest.content)) {
    for (const key of ['paramLabels', 'ui', 'sampleLabels', 'featureLabels', 'limitLabels', 'errorMessages'] as const) {
      if (partial?.[key] && Object.values(partial[key]).some(value => typeof value !== 'string' || !value.trim())) problems.push(`Invalid ${locale} ${key}`);
    }
    for (const id of Object.keys(partial?.paramLabels ?? {})) if (!allowedLabels.has(id)) problems.push(`Unexpected ${locale} param label: ${id}; use ui`);
  }
  for (const sample of manifest.samples) labelled('sample', sample.id, content.sampleLabels);
  for (const feature of manifest.features) labelled('feature', feature.id, content.featureLabels);
  for (const id of Object.keys(manifest.freeLimits)) labelled('limit', id, content.limitLabels);
  for (const code of new Set([...errorCodes, ...Object.keys(content.errorMessages)])) labelled('error', code, content.errorMessages);
  for (const preset of manifest.presets) for (const key of Object.keys(preset.params)) if (!params.has(key)) problems.push(`Preset ${preset.id} references unknown param: ${key}`);
  for (const action of actions) {
    const op = manifest.operations.find(op => op.id === action.operation);
    if (!op) problems.push(`Unknown action operation: ${action.id}`);
    if (!Number.isFinite(action.rank)) problems.push(`Invalid action rank: ${action.id}`);
    if (!Number.isInteger(action.minFiles) || !Number.isInteger(action.maxFiles) || action.minFiles < (action.maxFiles === 0 ? 0 : 1) || action.maxFiles < action.minFiles || action.maxFiles > manifest.accepts.maxFiles) problems.push(`Invalid action file range: ${action.id}`);
    if ((action.maxFiles === 0 ? action.accepts.length !== 0 || op?.input.length !== 0 : !action.accepts.length) || action.accepts.some(type => !manifest.accepts.types.includes(type) || !op?.input.includes(type))) problems.push(`Invalid action accepts: ${action.id}`);
    if (action.presetId && !manifest.presets.some(preset => preset.id === action.presetId)) problems.push(`Unknown action preset: ${action.id}`);
    for (const [key,value] of Object.entries(action.params)) {
      const spec=manifest.operations.flatMap(op=>Object.entries(op.params)).find(([id])=>id===key)?.[1];
      if (!spec) {problems.push(`Unknown action param: ${action.id}.${key}`);continue;}
      const valid=spec.type==='enum' ? typeof value==='string' && spec.values.includes(value) : spec.type==='number' ? typeof value==='number' && Number.isFinite(value) && value>=spec.min && value<=spec.max : spec.type==='boolean' ? typeof value==='boolean' : typeof value==='string' && value.length<=spec.maxLength;
      if(!valid)problems.push(`Invalid action param: ${action.id}.${key}`);
    }
    labelled('action', `action.${action.id}`, content.ui);
    const label = content.ui?.[`action.${action.id}`] ?? '';
    if (label.trim().split(/\s+/).length < 2 || label.trim().split(/\s+/).length > 3) problems.push(`Action label must contain 2–3 words: ${action.id}`);
  }
  return problems;
}
