/** Plain files that can be read without parsing or executing their contents. */
const formats = [
  { extensions: ['txt', 'text', 'log'], type: 'text/plain', language: '' },
  { extensions: ['json'], type: 'application/json', language: 'json' },
  { extensions: ['jsonl', 'ndjson'], type: 'application/x-ndjson', language: 'json' },
  { extensions: ['yaml', 'yml'], type: 'application/yaml', language: 'yaml' },
  { extensions: ['js', 'mjs', 'cjs', 'jsx'], type: 'text/javascript', language: 'javascript' },
  { extensions: ['ts', 'mts', 'cts', 'tsx'], type: 'text/typescript', language: 'typescript' },
  { extensions: ['py', 'pyw'], type: 'text/x-python', language: 'python' },
  { extensions: ['rb'], type: 'text/x-ruby', language: 'ruby' },
  { extensions: ['sh', 'bash', 'zsh'], type: 'text/x-shellscript', language: 'bash' },
  { extensions: ['c', 'h'], type: 'text/x-c', language: 'c' },
  { extensions: ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx'], type: 'text/x-c++', language: 'cpp' },
  { extensions: ['cs'], type: 'text/x-csharp', language: 'csharp' },
  { extensions: ['java'], type: 'text/x-java-source', language: 'java' },
  { extensions: ['go'], type: 'text/x-go', language: 'go' },
  { extensions: ['rs'], type: 'text/x-rust', language: 'rust' },
  { extensions: ['php'], type: 'text/x-php', language: 'php' },
  { extensions: ['swift'], type: 'text/x-swift', language: 'swift' },
  { extensions: ['kt', 'kts'], type: 'text/x-kotlin', language: 'kotlin' },
  { extensions: ['r'], type: 'text/x-r', language: 'r' },
  { extensions: ['sql'], type: 'application/sql', language: 'sql' },
  { extensions: ['css'], type: 'text/css', language: 'css' },
  { extensions: ['scss'], type: 'text/x-scss', language: 'scss' },
  { extensions: ['xml'], type: 'application/xml', language: 'xml' },
  { extensions: ['toml'], type: 'application/toml', language: 'toml' },
  { extensions: [], type: 'text/yaml', language: 'yaml' },
  { extensions: [], type: 'application/x-yaml', language: 'yaml' },
  { extensions: [], type: 'application/javascript', language: 'javascript' },
  { extensions: [], type: 'application/typescript', language: 'typescript' },
  { extensions: [], type: 'text/xml', language: 'xml' },
];
const subtitleAndDiffFormats = [
  { extensions: ['srt'], type: 'application/x-subrip', language: '' },
  { extensions: ['vtt'], type: 'text/vtt', language: '' },
  { extensions: ['patch', 'diff'], type: 'text/x-diff', language: '' },
];
export const subtitleAndDiffTypes = subtitleAndDiffFormats.map(format => format.type);
export const subtitleAndDiffExtensions = subtitleAndDiffFormats.flatMap(format => format.extensions.map(extension => `.${extension}`));
export const textFileTypes = formats.map(format => format.type);
export const textFileExtensions = formats.flatMap(format => format.extensions.map(extension => `.${extension}`));
export function textFileType(name: string): string | undefined {
  const extension = name.toLowerCase().split('.').pop() ?? '';
  return formats.find(format => format.extensions.includes(extension))?.type
    ?? subtitleAndDiffFormats.find(format => format.extensions.includes(extension))?.type;
}
export function textFileLanguage(type: string, name: string): string {
  const extension = name.toLowerCase().split('.').pop();
  if (['text/javascript', 'application/javascript'].includes(type) && extension === 'jsx') return 'jsx';
  if (['text/typescript', 'application/typescript'].includes(type) && extension === 'tsx') return 'tsx';
  return formats.find(format => format.type === type)?.language ?? '';
}

/** A signed plain number (-3, +1.5, -1,200.50, -1e3, -4%) is data, not a formula: leave it as typed. */
const plainNumber=/^[+-]?(?=\.?\d)(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:[eE][+-]?\d+)?%?$/;
export function safeCsv(value:string){return /^[=+\-@\t\r]/.test(value)&&!(/\d/.test(value)&&plainNumber.test(value))?"'"+value:value;}
