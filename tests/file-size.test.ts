import { expect, it } from 'vitest';
import { formatFileSize } from '@repo/core';
import { limitsText, llmsText } from '../apps/web/src/discovery';
import { manifest } from '../packages/tools/image-convert/src/manifest';

it.each([
  [0, '0 B'], [1, '1 B'], [5, '5 B'], [999, '999 B'],
  [1000, '1.0 KB'], [4200, '4.2 KB'], [9990, '10 KB'],
  [10000, '10 KB'], [35000, '35 KB'], [999999, '1.0 MB'],
  [1000000, '1.0 MB'], [1200000, '1.2 MB'], [35000000, '35 MB'],
])('formats %s bytes as %s', (bytes, text) => {
  expect(formatFileSize(bytes)).toBe(text);
});

it.each([[5,'5 B'],[4200,'4.2 KB'],[35000,'35 KB'],[1200000,'1.2 MB']] as const)('uses the same %s-byte label in facts and both llms files', (bytes,text) => {
  const tool=structuredClone(manifest);tool.accepts.maxBytes=bytes;
  const site={name:'Test',url:'https://example.test',operator:'Test maker',supportEmail:'test@example.test'};
  expect(limitsText(tool).join('\n')).toContain(`Maximum file size: ${text} per file.`);
  for(const full of [false,true])expect(llmsText([tool],site,{configured:false,skus:[]},[],full)).toContain(`Maximum file size: ${text} per file.`);
});
