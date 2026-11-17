import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import type ExcelJS from 'exceljs';

it('ExcelJS browser bundle writes an XLSX without Node globals, a DOM or a network',async()=>{
  const require=createRequire(import.meta.url);
  const source=await readFile(require.resolve('exceljs/dist/exceljs.min.js'),'utf8');
  const module={exports:{}};
  const sandbox:Record<string,unknown>={module,exports:module.exports,Uint8Array,ArrayBuffer,TextEncoder,TextDecoder,setTimeout,clearTimeout,Promise};
  sandbox.self=sandbox;
  vm.runInNewContext(source,sandbox,{timeout:3000});
  const library=module.exports as typeof ExcelJS;
  const workbook=new library.Workbook();
  workbook.addWorksheet('Test').addRow([new Date('2026-01-02T00:00:00Z'),'=1+1',123.45]);
  const bytes=await workbook.xlsx.writeBuffer();
  expect([...new Uint8Array(bytes).slice(0,2)]).toEqual([80,75]);
  for(const name of ['window','document','navigator','process','require','fetch','Buffer'])expect(sandbox[name]).toBeUndefined();
});
