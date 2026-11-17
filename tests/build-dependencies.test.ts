import { expect, it } from 'vitest';
import { repeatedLargeModules } from '../scripts/build-dependencies.mjs';
it('detects repeated large modules across raw assets and transformed chunks',()=>{
  const module='exceljs/dist/exceljs.min.js';
  expect(repeatedLargeModules([
    {module,bytes:947702,file:'_astro/exceljs.min-raw.js'},
    {module,bytes:903571,file:'_astro/exceljs.min-bundled.js'},
  ])).toEqual([{module,files:['_astro/exceljs.min-raw.js','_astro/exceljs.min-bundled.js']}]);
});
it('allows distinct large entry modules in a package and deduplicates repeated metadata',()=>{
  expect(repeatedLargeModules([
    {module:'pdfjs-dist/build/pdf.mjs',bytes:950000,file:'_astro/bank.js'},
    {module:'pdfjs-dist/build/pdf.worker.mjs',bytes:2160000,file:'_astro/pdf.worker.js'},
    {module:'exceljs/dist/exceljs.min.js',bytes:947702,file:'_astro/exceljs.js'},
    {module:'exceljs/dist/exceljs.min.js',bytes:947702,file:'_astro/exceljs.js'},
  ])).toEqual([]);
});
