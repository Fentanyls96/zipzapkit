import { toolCatalog } from './catalog-base';
import { runtimes, type ToolRegistration } from './tool-runtimes';
export type { ToolRegistration } from './tool-runtimes';

export const registry: ToolRegistration[] = toolCatalog.map(entry => {
  const runtime = runtimes[entry.manifest.id];
  if (!runtime) throw new Error(`Missing workspace registration: ${entry.manifest.id}`);
  return { ...entry, ...runtime };
});
export const categories = (['documents','images','media','cad-data'] as const).filter(category => toolCatalog.some(entry => entry.manifest.category === category));
export { toolRoutes } from './catalog-base';
