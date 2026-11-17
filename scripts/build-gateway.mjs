import { build } from 'esbuild';
// Build-only: no Wrangler, dev process, account, network access or deployment.
await build({
  entryPoints: ['workers/gateway/src/index.ts'], outfile: 'workers/gateway/dist/worker.mjs',
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
  metafile: true, logLevel: 'warning',
}).then(result => {
  if (result.metafile.outputs['workers/gateway/dist/worker.mjs'].imports.length) throw new Error('Gateway has unresolved runtime imports');
  console.log('Gateway built: self-contained Worker module');
});
