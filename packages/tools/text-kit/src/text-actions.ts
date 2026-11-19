import type { ActionSpec, OperationSpec, PresetSpec } from '@repo/core/contract';
import { subtitleAndDiffExtensions, subtitleAndDiffTypes, textFileExtensions, textFileTypes } from '@repo/core/text-formats';
import { offeredEncodings, unsupportedEncodings } from './encodings.js';

const subtitles = ['application/x-subrip', 'text/vtt'];
const textTypes = ['text/plain', ...textFileTypes.filter(type => type !== 'text/plain'), ...subtitleAndDiffTypes, 'text/csv', 'text/tab-separated-values', 'text/markdown', 'text/html', 'text/calendar', 'application/x-ipynb+json', 'text/*'];
const textExtensions = [...textFileExtensions, ...subtitleAndDiffExtensions, '.csv', '.tsv', '.md', '.markdown', '.html', '.htm', '.ics', '.ipynb'];
export const textIntake = { types: textTypes, extensions: textExtensions, maxFiles: 50, maxBytes: 50_000_000 };
export const textFormatLabels = {
  'text/plain': 'Plain text', 'application/json': 'JSON', 'application/x-ndjson': 'JSONL',
  'application/yaml': 'YAML', 'text/yaml': 'YAML', 'application/x-yaml': 'YAML',
  'text/javascript': 'JavaScript', 'application/javascript': 'JavaScript',
  'text/typescript': 'TypeScript', 'application/typescript': 'TypeScript',
  'text/x-python': 'Python', 'text/x-ruby': 'Ruby', 'text/x-shellscript': 'Shell script',
  'text/x-c': 'C', 'text/x-c++': 'C++', 'text/x-csharp': 'C#', 'text/x-java-source': 'Java',
  'text/x-go': 'Go', 'text/x-rust': 'Rust', 'text/x-php': 'PHP', 'text/x-swift': 'Swift',
  'text/x-kotlin': 'Kotlin', 'text/x-r': 'R', 'application/sql': 'SQL', 'text/css': 'CSS', 'text/x-scss': 'SCSS',
  'application/xml': 'XML', 'text/xml': 'XML', 'application/toml': 'TOML',
  'application/x-subrip': 'SRT', 'text/vtt': 'WebVTT', 'text/x-diff': 'Unified patch',
  'text/csv': 'CSV', 'text/tab-separated-values': 'TSV', 'text/markdown': 'Markdown', 'text/html': 'HTML',
  'text/calendar': 'iCalendar', 'application/x-ipynb+json': 'Jupyter notebook', 'text/*': 'Other text formats',
};
export const modes = ['json', 'yaml-json', 'json-yaml', 'xml', 'xml-json', 'json-xml', 'subtitles', 'encoding', 'compare'];
const mode = { type: 'enum', values: modes, default: 'json' } as const;

export const textOperations: OperationSpec[] = [
  {
    id: 'subtitles', input: subtitles, output: subtitles,
    params: {
      mode, subFormat: { type: 'enum', values: ['vtt', 'srt', 'same'], default: 'same' },
      shiftMs: { type: 'number', min: -36_000_000, max: 36_000_000, default: 0, step: 1 },
      fromCue: { type: 'number', min: 1, max: 100_000, default: 1, step: 1 },
    },
  },
  {
    id: 'encoding', input: textTypes, output: textTypes,
    params: {
      mode, sourceEncoding: { type: 'enum', values: [...offeredEncodings, ...unsupportedEncodings], default: 'auto' },
      bom: { type: 'boolean', default: false },
      lineEndings: { type: 'enum', values: ['keep', 'lf', 'crlf'], default: 'keep' },
    },
  },
  {
    id: 'compare', input: textTypes, output: ['text/x-diff', 'text/html'],
    params: {
      mode, ignoreWhitespace: { type: 'boolean', default: false }, ignoreCase: { type: 'boolean', default: false },
      ignoreLineEndings: { type: 'boolean', default: true }, context: { type: 'number', min: 0, max: 20, default: 3, step: 1 },
    },
  },
];

const pages = [
  {
    id: 'srt-to-vtt', operation: 'subtitles', params: { mode: 'subtitles', subFormat: 'vtt' }, accepts: ['application/x-subrip'],
    title: 'SRT to VTT', h1: 'Convert SRT to VTT.',
    tagline: 'Make SRT subtitles work on the web.',
    description: 'Convert SRT subtitles to WebVTT for browser video players, with the option to shift cue timing.',
    answer: 'Convert SRT subtitles to WebVTT with a WEBVTT header and dot milliseconds for browser video players. The converter accepts SRT with CRLF, a UTF-8 BOM or missing cue numbers. Bold, italic and underline tags are kept. Other tags are removed and reported, while the words in the cue stay.',
    steps: ['Choose an SRT file.', 'Convert to WebVTT.', 'Download the VTT file.'],
    faq: [
      { q: 'Will italic text survive?', a: 'Yes. Basic italic, bold and underline tags are kept.' },
      { q: 'What happens to font tags?', a: 'Font tags are removed and counted in a warning. The enclosed words stay in the cue.' },
      { q: 'Do SRT cues need numbers?', a: 'Cue numbers are optional. Each cue needs its timing line.' },
    ],
    button: 'Convert subtitles', hint: 'Make a WebVTT subtitle file.', outcome: 'You will get a VTT file.',
  },
  {
    id: 'vtt-to-srt', operation: 'subtitles', params: { mode: 'subtitles', subFormat: 'srt' }, accepts: ['text/vtt'],
    title: 'VTT to SRT', h1: 'Convert VTT to SRT.',
    tagline: 'Make WebVTT subtitles work as SRT.',
    description: 'Convert WebVTT to numbered SRT subtitles with comma milliseconds and readable cue text.',
    answer: 'Convert WebVTT subtitles to SRT, including cues with times written without hours. The converter numbers the cues from one and writes comma milliseconds so players can read the result as SRT. It reports removed style, region and note blocks, and cue settings. Dialogue stays when speaker tags are removed.',
    steps: ['Choose a VTT file.', 'Convert to SRT.', 'Download the SRT file.'],
    faq: [
      { q: 'Are styles and positions kept?', a: 'Style and region blocks and cue settings are removed. The panel counts what was dropped.' },
      { q: 'What happens to speaker tags?', a: 'A voice tag is removed and its spoken text stays.' },
      { q: 'Can WebVTT times omit hours?', a: 'Yes. The SRT download adds an hours field and uses a comma before the milliseconds.' },
    ],
    button: 'Convert subtitles', hint: 'Make a numbered SRT subtitle file.', outcome: 'You will get an SRT file.',
  },
  {
    id: 'shift-subtitle-timing', operation: 'subtitles', params: { mode: 'subtitles', subFormat: 'same' }, accepts: subtitles,
    title: 'Shift subtitle timing', h1: 'Shift subtitle timing.',
    tagline: 'Move SRT or VTT cues earlier or later.',
    description: 'Sync SRT or WebVTT subtitles by shifting cue times in milliseconds. Start with any cue and keep the original format.',
    answer: 'Shift SRT or WebVTT cue times by a positive or negative number of milliseconds. The starting cue and all later cues move together. Cues that end at or before zero are removed, and any remaining negative start time is set to zero. By default the download keeps your subtitle format.',
    steps: ['Choose an SRT or VTT file.', 'Enter the shift and starting cue.', 'Shift and download the subtitles.'],
    faq: [
      { q: 'How do I move subtitles earlier?', a: 'Enter a negative shift in milliseconds. To move subtitles later, enter a positive shift.' },
      { q: 'Can I leave the first cues alone?', a: 'Choose the first cue you want to move by its position in the file, starting at one.' },
      { q: 'What if a cue moves before zero?', a: 'A cue ending at or before zero is removed. A cue that still ends after zero starts at zero.' },
    ],
    button: 'Shift subtitles', hint: 'Move cues earlier or later.', outcome: 'You will get a subtitle file with new timing.',
  },
  {
    id: 'convert-to-utf8', operation: 'encoding', params: { mode: 'encoding' }, accepts: textTypes,
    title: 'Convert text to UTF-8', h1: 'Convert text to UTF-8.',
    tagline: 'Fix garbled text in plain files.',
    description: 'Fix garbled text (乱码) by converting GBK, Shift_JIS or another text encoding to UTF-8. Check the preview before downloading.',
    answer: 'Convert text such as GBK, Shift_JIS or Windows-1251 to UTF-8. Automatic encoding detection is statistical and can be wrong on short files. Check the preview and choose another source encoding if needed. The download keeps the file name and extension, with an option to keep or change line endings.',
    steps: ['Choose a text file.', 'Convert and check the preview.', 'Download or try another source encoding.'],
    faq: [
      { q: 'How do I fix garbled Chinese text?', a: 'Try automatic detection, then check the preview. If the characters still look wrong, choose GBK, GB18030 or Big5 to match the source.' },
      { q: 'Can automatic detection be wrong?', a: 'Yes. The detector looks for byte patterns, so short files can be hard to identify.' },
      { q: 'What if I see replacement characters?', a: 'Choose another source encoding and check the preview again.' },
    ],
    button: 'Convert encoding', hint: 'Read garbled text and save it as UTF-8.', outcome: 'You will get a UTF-8 copy of your file.',
  },
  {
    id: 'csv-utf8-for-excel', operation: 'encoding', params: { mode: 'encoding', bom: true }, accepts: ['text/csv'],
    title: 'UTF-8 CSV for Excel', h1: 'Fix CSV text for Excel.',
    tagline: 'Keep accents and Chinese readable in Excel.',
    description: 'Convert a CSV to UTF-8 with a BOM so Excel reads accented letters and Chinese characters correctly.',
    answer: 'Convert a CSV to UTF-8 with a byte order mark (BOM) that helps Excel recognise the encoding. The data remains CSV with the same name. Review the preview to make sure accents and Chinese characters are correct before downloading, and pick another source encoding if the preview looks wrong.',
    steps: ['Choose your CSV file.', 'Convert and check the preview.', 'Download the CSV and open it in Excel.'],
    faq: [
      { q: 'Why add a UTF-8 BOM?', a: 'The marker at the start tells Excel the file is UTF-8 when it opens the CSV.' },
      { q: 'Will my CSV become an Excel workbook?', a: 'The output stays CSV and keeps its original name and extension.' },
      { q: 'What if the preview is garbled?', a: 'Choose the encoding of the original CSV and check the preview again.' },
    ],
    button: 'Fix CSV text', hint: 'Save readable UTF-8 CSV for Excel.', outcome: 'You will get a UTF-8 CSV file.',
  },
  {
    id: 'compare-text-files', operation: 'compare', params: { mode: 'compare' }, accepts: textTypes,
    title: 'Compare text files', h1: 'Compare two text files.',
    tagline: 'See what changed between versions.',
    description: 'Compare two text files and download an HTML report and a unified patch. Choose whether to ignore case, whitespace or line endings.',
    answer: 'Compare two files with the original first and the revised file second. Download a standalone HTML report and a unified patch that can turn the original text into the revised text. If the files match under your settings, no downloads are needed. The report opens without a network connection.',
    steps: ['Choose the original and revised files.', 'Check their order and compare.', 'Download the patch and HTML report.'],
    faq: [
      { q: 'Which file goes first?', a: 'Choose the original first and the revised copy second. The patch applies in that direction.' },
      { q: 'Can I ignore formatting changes?', a: 'You can ignore case, leading and trailing whitespace on each line, or differences between LF and CRLF. If changes remain, the downloadable patch still includes all changes.' },
      { q: 'How large can the files be?', a: 'Each file can have up to 5 MB and 200,000 lines. A comparison that takes too long returns an error.' },
    ],
    button: 'Compare files', hint: 'See changes in a patch and an HTML report.', outcome: 'Changes come as a patch and an HTML report.',
  },
] satisfies Array<{ id: string; operation: string; params: ActionSpec['params']; accepts: string[]; title: string; h1: string; description: string; tagline: string; answer: string; steps: string[]; faq: { q: string; a: string }[]; button: string; hint: string; outcome: string }>;

export const textActions: ActionSpec[] = pages.map(({ id, operation, params, accepts }, index) => ({
  id, operation, params, accepts, minFiles: operation === 'compare' ? 2 : 1, maxFiles: operation === 'compare' ? 2 : 1,
  rank: 100 + index, presetId: id,
}));
export const textPresets: PresetSpec[] = pages.map(({ id, params, title, h1, tagline, description, answer, steps, faq }) => ({
  id, slug: id, params, content: { en: { title, h1, tagline, description, answer, steps, faq } },
}));
export const textActionCopy = Object.fromEntries(pages.flatMap(({ id, title, button, hint, outcome }) => [
  ['action.' + id, id === 'convert-to-utf8' ? 'Convert to UTF-8' : id === 'csv-utf8-for-excel' ? 'Fix Excel CSV' : title], ['actionHint.' + id, hint], ['button.' + id, button], ['outcome.' + id, outcome],
]));
