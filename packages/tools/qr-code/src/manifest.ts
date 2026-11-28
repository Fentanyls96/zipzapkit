import type { ParamsSchema, PresetSpec, ToolManifest } from '@repo/core/contract';

const pictures = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];
const lists = ['text/plain', 'text/csv'];
const qrOutputs = ['image/png', 'image/svg+xml'];
const makeOptions = {
  ecc: { type: 'enum', values: ['L', 'M', 'Q', 'H'], default: 'M' },
  qrSize: { type: 'number', min: 128, max: 4096, step: 1, default: 1024 },
  dark: { type: 'string', maxLength: 7, default: '#000000' },
  light: { type: 'string', maxLength: 7, default: '#ffffff' },
  qrFormat: { type: 'enum', values: ['png', 'svg'], default: 'png' },
} satisfies ParamsSchema;

export const engineErrorCodes = [
  'invalid-input', 'invalid-options', 'image-invalid', 'reader-unavailable', 'too-long',
  'low-contrast', 'size-too-small', 'empty-list', 'too-many-lines', 'cancelled',
] as const;

const trademark = {
  q: 'Who owns the QR Code trademark?',
  a: 'QR Code is a registered trademark of DENSO WAVE INCORPORATED.',
};

const readerFaq = [
  { q: 'Will the reader open a link?', a: 'It displays the full address as plain text so you can check it first.' },
  { q: 'Can a picture contain several codes?', a: 'The reader looks for up to 20 codes in each picture.' },
  { q: 'What if no code is found?', a: 'Try a sharper picture with the whole code in view.' },
  trademark,
];

const presets: PresetSpec[] = [
  {
    id: 'qr-code-reader', slug: 'qr-code-reader', params: { codeKinds: 'qr' },
    content: { en: {
      title: 'QR code reader from pictures',
      h1: 'Read QR codes from pictures',
      tagline: 'See the text behind a QR code',
      description: 'Read QR codes from screenshots and photos. Check the text and download a CSV.',
      answer: 'The QR code reader extracts text from QR codes in photos and screenshots. Add pictures, read the codes, and review the full text before deciding what to do with it. The result shows each code separately. You can also download a CSV with the file name, format and text.',
      steps: ['Add screenshots or photos.', 'Read the QR codes.', 'Check the text and download the CSV.'],
      faq: readerFaq,
      ui: { bubbleIdle: 'Drop QR code pictures', dropHint: 'PNG, JPG, WebP, GIF or AVIF' },
    } },
  },
  {
    id: 'barcode-reader', slug: 'barcode-reader', params: { codeKinds: 'barcodes' },
    content: { en: {
      title: 'Barcode reader from pictures',
      h1: 'Read barcodes from pictures',
      tagline: 'Get the numbers and text from barcodes',
      description: 'Read barcodes such as EAN and Code 128 from pictures. Review the values and save them as CSV.',
      answer: 'The barcode reader extracts values from pictures of barcodes, such as EAN product labels and Code 128. Add pictures of the labels you want to read and review the values shown beside each format. Download the CSV to keep a list with the source file name for each code.',
      steps: ['Add your barcode pictures.', 'Read the barcodes.', 'Check the values and download the CSV.'],
      faq: [
        { q: 'Which barcodes can I read?', a: 'Supported formats include EAN, UPC, Code 39 and Code 128.' },
        ...readerFaq,
      ],
      ui: { bubbleIdle: 'Drop barcode pictures', dropHint: 'PNG, JPG, WebP, GIF or AVIF' },
    } },
  },
  {
    id: 'qr-code-generator', slug: 'qr-code-generator', params: {},
    content: { en: {
      title: 'QR code generator for text and links',
      h1: 'Make a QR code',
      tagline: 'Turn text or a link into a QR code',
      description: 'Make a QR code from text or a link. Preview the colors and download a PNG or SVG.',
      answer: 'The QR code generator turns text or a link into a scannable image. Enter the exact content you want the code to hold, then adjust the colors, size and error correction. Check the live preview and download a PNG for sharing or an SVG for scaling and print.',
      steps: ['Enter text or a link.', 'Check the preview and choose a format.', 'Download the QR code.'],
      faq: [
        { q: 'Which format should I choose?', a: 'PNG is useful for sharing as an image. SVG scales for print.' },
        { q: 'What is error correction?', a: 'It helps a scanner recover the text if part of the code is damaged. Higher levels leave less room for text.' },
        { q: 'Can I use custom colors?', a: 'Yes. Choose a dark foreground and a light background with clear contrast.' },
        trademark,
      ],
      ui: { bubbleIdle: 'Make a QR code', dropHint: 'Enter text after the workspace opens' },
    } },
  },
  {
    id: 'bulk-qr-code-generator', slug: 'bulk-qr-code-generator', params: {},
    content: { en: {
      title: 'Bulk QR code generator from a list',
      h1: 'Make QR codes in bulk',
      tagline: 'Turn a list into a ZIP of QR codes',
      description: 'Make one QR code per line from a TXT or CSV list. Download numbered PNG or SVG files in a ZIP.',
      answer: 'The bulk QR code generator makes a separate code for each nonempty line in a TXT or CSV file. Put one value on each line, choose PNG or SVG, and download the ZIP. The images are numbered in list order, so you can match them to the original values.',
      steps: ['Put one value on each line.', 'Add the list and choose a format.', 'Download the ZIP of numbered codes.'],
      faq: [
        { q: 'How should I lay out the list?', a: 'Put one value on each line, without a header.' },
        { q: 'What happens to blank lines?', a: 'They are skipped and counted in the result.' },
        { q: 'How many values can I use?', a: 'The list can contain up to 500 nonempty lines.' },
        trademark,
      ],
      ui: { bubbleIdle: 'Drop your code list', dropHint: 'TXT or CSV' },
    } },
  },
];

export const readerAsset = {
  id: 'zxing-reader',
  url: '/assets/codes/zxing_reader-3.1.7.wasm',
  bytes: 946598,
  sha256: '33c8c50be17d0bb05454b4fd3ffb5b5ab9a8e8d1c0ebeb21a1adf4a89c1a8b59',
};

export const manifest: ToolManifest = {
  id: 'qr-code',
  version: '0.1.0',
  category: 'images',
  status: 'live',
  related: ['image-convert'],
  accepts: {
    types: [...pictures, ...lists],
    extensions: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.txt', '.csv'],
    maxFiles: 50, maxBytes: 50 * 1024 * 1024,
  },
  network: 'none',
  requires: [],
  assets: [readerAsset],
  operations: [
    { id: 'read', input: pictures, output: ['text/csv'], params: {
      codeKinds: { type: 'enum', values: ['all', 'qr', 'barcodes'], default: 'all' },
    } },
    { id: 'generate', input: [], output: qrOutputs, params: {
      text: { type: 'string', maxLength: 2000, default: '', url: false }, ...makeOptions,
    } },
    { id: 'generate-list', input: lists, output: ['application/zip'], params: makeOptions },
  ],
  actions: [
    { id: 'read-qr', operation: 'read', params: { codeKinds: 'qr' }, accepts: pictures, minFiles: 1, maxFiles: 50, rank: 300, presetId: 'qr-code-reader' },
    { id: 'read-barcode', operation: 'read', params: { codeKinds: 'barcodes' }, accepts: pictures, minFiles: 1, maxFiles: 50, rank: 301, presetId: 'barcode-reader' },
    { id: 'generate', operation: 'generate', params: {}, accepts: [], minFiles: 0, maxFiles: 0, rank: 302, presetId: 'qr-code-generator' },
    { id: 'generate-list', operation: 'generate-list', params: {}, accepts: lists, minFiles: 1, maxFiles: 1, rank: 303, presetId: 'bulk-qr-code-generator' },
  ],
  features: [],
  freeLimits: { codesPerPicture: 20, listValues: 500 },
  presets,
  samples: [],
  benchmarks: [],
  dependencies: [
    { name: 'saxes', spdx: 'ISC', url: 'https://www.npmjs.com/package/saxes', use: 'runtime' },
    { name: 'xmlchars', spdx: 'MIT', url: 'https://www.npmjs.com/package/xmlchars', use: 'runtime' },
    { name: 'qr', spdx: '(MIT OR Apache-2.0)', url: 'https://github.com/paulmillr/qr', use: 'runtime' },
    { name: 'zxing-wasm', spdx: 'MIT', url: 'https://github.com/Sec-ant/zxing-wasm', use: 'runtime' },
    { name: 'type-fest', spdx: '(MIT OR CC0-1.0)', url: 'https://www.npmjs.com/package/type-fest', use: 'runtime' },
    { name: '@types/emscripten', spdx: 'MIT', url: 'https://www.npmjs.com/package/@types/emscripten', use: 'runtime' },
    { name: 'tagged-tag', spdx: 'MIT', url: 'https://www.npmjs.com/package/tagged-tag', use: 'runtime' },
    { name: 'zxing-cpp', spdx: 'Apache-2.0', url: 'https://github.com/zxing-cpp/zxing-cpp', use: 'runtime' },
    { name: 'zint', spdx: 'BSD-3-Clause', url: 'https://github.com/zint/zint', use: 'runtime' },
    { name: 'fflate', spdx: 'MIT', url: 'https://www.npmjs.com/package/fflate', use: 'runtime' },
    { name: 'react', spdx: 'MIT', url: 'https://www.npmjs.com/package/react', use: 'runtime' },
  ],
  content: { en: {
    title: 'QR codes and barcodes',
    h1: 'Read and make QR codes',
    tagline: 'Read codes from pictures or make your own',
    description: 'Read QR codes and barcodes from pictures. Make a single QR image or a ZIP from a list.',
    answer: 'Use the code tools to read QR codes and barcodes in photos and screenshots, then save the results as CSV. To make a QR code, enter text or a link and choose PNG or SVG. To make several codes at once, add a list with one value per line.',
    featureList: ['Read codes from pictures', 'Make PNG or SVG codes', 'Save a batch as ZIP'],
    steps: ['Choose a code tool.', 'Add pictures, a list or text.', 'Review the result and download it.'],
    faq: readerFaq,
    paramLabels: {
      codeKinds: 'Code types', all: 'All codes', qr: 'QR codes', barcodes: 'Barcodes',
      text: 'Text or link', ecc: 'Error correction', L: 'Low (L)', M: 'Medium (M)', Q: 'Quartile (Q)', H: 'High (H)',
      qrSize: 'Size in pixels', dark: 'Dark color', light: 'Light color',
      qrFormat: 'Image format', png: 'PNG', svg: 'SVG',
    },
    ui: {
      menuLine: 'Read and make codes',
      menuBadge: 'IMG',
      openGroup: 'Open code tools',
      'image/png': 'PNG',
      'image/jpeg': 'JPG',
      'image/webp': 'WebP',
      'image/gif': 'GIF',
      'image/avif': 'AVIF',
      'image/svg+xml': 'SVG',
      'text/plain': 'TXT',
      'text/csv': 'CSV',
      'application/zip': 'ZIP',
      bubbleIdle: 'Drop pictures or a list',
      dropHint: 'Pictures, TXT or CSV',
      unsupportedNext: 'Choose a picture or a TXT or CSV list.',
      'action.read-qr': 'Read QR codes',
      'action.read-barcode': 'Read barcodes',
      'action.generate': 'Make QR code',
      'action.generate-list': 'Make QR codes',
      'actionHint.read-qr': 'Get the text from QR code pictures.',
      'actionHint.read-barcode': 'Get the values from barcode pictures.',
      'actionHint.generate': 'Turn text or a link into a QR code.',
      'actionHint.generate-list': 'Make one QR image per line.',
      readButton: 'Read codes',
      listButton: 'Make QR codes',
      downloadCsv: 'Download CSV',
      downloadZip: 'Download ZIP',
      download: 'Download',
      reset: 'Start over',
      working: 'Zapping…',
      preview: 'QR code preview',
      previewEmpty: 'Enter text or a link to see the preview.',
      readEmpty: 'Read the pictures to see their codes here.',
      noCodes: 'No codes found. Try a sharper picture.',
      linkWarning: 'Check the address before you open it.',
      listOutcome: 'Get a ZIP of numbered QR images.',
      'outcome.generate': 'You’ll get **one QR code picture**.',
      'outcome.read': 'You’ll get **the text of each code** and one CSV list.',
      skipped: '{skipped} blank lines skipped.',
      skippedOne: '{skipped} blank line skipped.',
      privacy: 'No upload, no account',
      downloadError: 'Download failed. Try again.',
    },
    sampleLabels: {},
    featureLabels: {},
    limitLabels: { codesPerPicture: 'Codes per picture', listValues: 'Values per list' },
    errorMessages: {
      'invalid-input': 'Choose the files for this action and try again.',
      'invalid-options': 'Check the options and try again.',
      'image-invalid': 'This picture could not be opened. Try another copy.',
      'reader-unavailable': 'The reader could not start. Reload the page.',
      'too-long': 'This text is too long. Shorten it or lower error correction.',
      'low-contrast': 'These colors are too close. Pick a darker foreground or lighter background.',
      'size-too-small': 'This size is too small. Increase the size or choose SVG.',
      'empty-list': 'The list is empty. Add a value and try again.',
      'too-many-lines': 'The list has too many values. Use 500 or fewer.',
      cancelled: 'The action stopped. Try again.',
    },
  } },
};
