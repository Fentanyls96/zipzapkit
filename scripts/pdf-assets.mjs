import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
/** Both tool workers import one self-contained, version-pinned PDF.js API asset. */
export function sharedPdfApi() {
  const source=readFileSync(fileURLToPath(new URL('../node_modules/pdfjs-dist/legacy/build/pdf.mjs',import.meta.url)),'utf8');
  const hash=createHash('sha256').update(source).digest('hex').slice(0,12);
  const fileName=`_astro/pdf-api-${hash}.mjs`;
  return {
    name:'shared-pdf-api', enforce:'pre',
    resolveId(id) {if(id==='pdfjs-dist/legacy/build/pdf.mjs')return {id:`/${fileName}`,external:true};},
    generateBundle() {this.emitFile({type:'asset',fileName,source,originalFileName:'node_modules/pdfjs-dist/legacy/build/pdf.mjs'});},
  };
}
