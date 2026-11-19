import type { ToolEngine } from '@repo/core/contract';
import { generate, generateList } from './generator.js';
import { read } from './reader.js';

export { prepareReader } from './reader.js';
export const engine: ToolEngine = {
  operations: { read, generate, 'generate-list': generateList },
};
