/** Build metadata includes raw ?url assets as well as bundled modules. */
export function dependencyReport(target) {
  return {
    name:'dependency-report',
    generateBundle(_options,bundle) {
      const entries=[];
      const graph=[];
      const modulePath=id=>id.replaceAll('\\','/').split('/node_modules/').at(-1).replace(/\?.*$/,'');
      const dependency=id=>id.replaceAll('\\','/').match(/\/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1];
      for(const artifact of Object.values(bundle)) {
        if(artifact.type==='chunk')graph.push({
          file:artifact.fileName, imports:artifact.imports.map(path=>path.replace(/^\//,'')), dynamicImports:artifact.dynamicImports.map(path=>path.replace(/^\//,'')),
          css:[...(artifact.viteMetadata?.importedCss ?? [])],
          // Vite inlines worker / ?url asset URLs instead of retaining imports.
          // Keep them distinct from static imports: the registry names every
          // tool worker, but only the selected worker runs and warms its assets.
          assets:[...new Set([...artifact.code.matchAll(/["'`](\/_astro\/[^"'`]+\.(?:m?js|css|pfb|ttf|bcmap))["'`]/g)].map(match=>match[1].slice(1)))],
          modules:Object.keys(artifact.modules).flatMap(id=>{
            const local=id.replaceAll('\\','/').match(/\/((?:packages|apps)\/(?!.*node_modules).*\/src\/.*)$/)?.[1];
            return local ? [local] : [];
          }),
        });
        if(artifact.type==='chunk') {
          for(const [id,module] of Object.entries(artifact.modules)) {
            if(/\?(?:url|raw)(?:&|$)/.test(id))continue;
            const name=dependency(id);
            if(name && module.renderedLength)entries.push({dependency:name,module:modulePath(id),bytes:module.renderedLength,file:artifact.fileName});
          }
        } else if(/\.m?js$/.test(artifact.fileName)) {
          for(const id of artifact.originalFileNames ?? []) {
            const name=dependency('/'+id);
            if(name)entries.push({dependency:name,module:modulePath('/'+id),bytes:typeof artifact.source==='string' ? Buffer.byteLength(artifact.source) : artifact.source.length,file:artifact.fileName});
          }
        }
      }
      this.emitFile({type:'asset',name:`dependency-report-${target}.json`,source:JSON.stringify(entries)});
      this.emitFile({type:'asset',name:`asset-graph-${target}.json`,source:JSON.stringify(graph)});
    },
  };
}

/** Different entry modules (PDF.js API / PDF worker) are not duplicate copies. */
export function repeatedLargeModules(entries) {
  const modules=new Map();
  for(const entry of entries) {
    if(entry.bytes<250_000)continue;
    if(!modules.has(entry.module))modules.set(entry.module,new Set());
    modules.get(entry.module).add(entry.file);
  }
  return [...modules].filter(([,files])=>files.size>1).map(([module,files])=>({module,files:[...files]}));
}
