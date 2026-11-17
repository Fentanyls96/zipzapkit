import { execFileSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
const probe = resolve('packages/core/src/runtime/no-dom-probe.ts');
try {
  writeFileSync(probe, 'document.title;\nwindow.location;\nnavigator.userAgent;\nlocalStorage.clear();\n');
  let output = '';
  try { execFileSync(process.execPath, ['node_modules/typescript/bin/tsc','-p','tsconfig.engine.json','--pretty','false'], { encoding: 'utf8', stdio: 'pipe' }); }
  catch (error) { output = String(error.stdout); }
  for (const name of ['document','window','navigator','localStorage']) {
    if (!output.includes(`'${name}'`)) throw new Error(`Engine compile unexpectedly permits ${name}: ${output}`);
  }
  if (output.split('\n').filter(Boolean).some(line => !line.includes('no-dom-probe.ts'))) throw new Error(output);
  console.log('Engine negative compile: document, window, navigator, localStorage are type errors');
} finally { rmSync(probe, { force: true }); }
