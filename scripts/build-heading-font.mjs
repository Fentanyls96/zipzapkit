// Optional artwork build step; normal builds use the checked-in subset.
// FontTools 4.62.1 (MIT), with Node's built-in Brotli codec, keeps wght 200–800.
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { site } from '../apps/web/src/site.config.ts';
import { messages as m } from '../apps/web/src/messages/en.ts';
import { toolCatalog } from '../apps/web/src/catalog.ts';
const text = [site.name, m.homeTitle, m.inTheBox, m.bubbleIdle, ...Object.values(m.bubbles), m.dropTitle, m.actionChoice, m.homeUnsupported,
  ...toolCatalog.map(({ manifest }) => m.categories[manifest.category])].join('');
const codes = [...new Set([...text].map(char => char.codePointAt(0)))].sort((a, b) => a - b);
const unicodeRange = codes.map(code => `U+${code.toString(16)}`).join(',');
const source = 'node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2';
const output = 'apps/web/public/fonts/bricolage-grotesque-home.woff2';
// FontTools' WOFF2 tables use the Brotli Python API. Bridge its two byte
// operations to pinned Node so no second Brotli installation is needed.
const python = `
import sys, types, subprocess
import fontTools
assert fontTools.__version__ == '4.62.1', 'Use scripts/requirements-fonts.txt'
m = types.ModuleType('brotli'); m.MODE_FONT = 2; m.error = RuntimeError
def decode(data):
 return subprocess.run([sys.argv[1], '-e', "process.stdout.write(require('node:zlib').brotliDecompressSync(require('node:fs').readFileSync(0)))"], input=data, capture_output=True, check=True).stdout
def encode(data, **kwargs):
 return subprocess.run([sys.argv[1], '-e', "const z=require('node:zlib');process.stdout.write(z.brotliCompressSync(require('node:fs').readFileSync(0),{params:{[z.constants.BROTLI_PARAM_MODE]:z.constants.BROTLI_MODE_FONT,[z.constants.BROTLI_PARAM_QUALITY]:11}}))"], input=data, capture_output=True, check=True).stdout
m.decompress = decode; m.compress = encode; sys.modules['brotli'] = m
from fontTools import subset
subset.main([sys.argv[2], '--text=' + sys.argv[4], '--flavor=woff2', '--no-hinting', '--output-file=' + sys.argv[3]])
`;
execFileSync(process.env.FONT_PYTHON ?? 'python3', ['-c', python, process.execPath, source, output, text], { stdio: 'inherit' });
await writeFile('apps/web/src/brand/home-font.json', JSON.stringify({ text, unicodeRange }, null, 2) + '\n');
console.log(`Generated variable home heading subset: ${codes.length} glyphs`);
