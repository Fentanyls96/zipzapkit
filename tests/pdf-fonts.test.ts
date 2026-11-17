import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { manifest } from '../packages/tools/pdf-kit/src/manifest';
const {create}=createRequire(import.meta.url)('fontkitten');
it('ships parseable OFL fallback fonts and excludes the GPL Liberation font glob',async()=>{
  for(const style of ['Regular','Bold','Italic','BoldItalic']){
    const bytes=await readFile(`packages/tools/pdf-kit/assets/Arimo-${style}.ttf`),font=create(bytes);expect(font.hasGlyphForCodePoint(65)).toBe(true);let checksum=0;for(let i=0;i<bytes.length;i+=4)checksum=(checksum+bytes.readUInt32BE(i))>>>0;expect(checksum).toBe(0xb1b0afba);
  }
  expect(await readdir('packages/tools/pdf-kit/assets')).not.toEqual(expect.arrayContaining([expect.stringMatching(/Liberation/)]));
  expect(manifest.dependencies).toEqual(expect.arrayContaining([expect.objectContaining({name:'@fontsource/arimo',spdx:'OFL-1.1',use:'font'})]));
  const source=await readFile('apps/web/src/workers/pdf.ts','utf8');expect(source).toContain('standard_fonts/*.pfb');expect(source).not.toContain('standard_fonts/*.ttf');expect(source).toContain("filename.replace('LiberationSans-','Arimo-')");
});
