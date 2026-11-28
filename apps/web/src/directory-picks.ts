// Hand-picked order for the home page and the Tools menu. Everything else (names, lines, counts, links) comes from
// the tool catalog at build time. These are choices, not usage figures: nothing here is measured or ranked by use.

/** Pages offered in the home row "Start here", in this order. Each is an existing tool or preset page slug. */
export const startHere = ['merge-pdf', 'compress-pdf', 'pdf-to-jpg', 'image-convert', 'compress-jpg', 'docx-to-markdown', 'xlsx-to-csv', 'qr-code-generator', 'bank-pdf-to-excel'] as const;

/** Order of the kinds (tools) inside their category. A tool not listed follows, in catalog order. */
export const kindOrder = ['pdf-kit', 'doc-text', 'bank-pdf-to-excel', 'image-convert', 'qr-code', 'media-kit', 'sheet-kit', 'text-kit', 'zip-kit', 'file-hash'];

/** The actions that lead each kind's card (at most four are shown); the rest follow by rank inside "All N". */
export const leadActions: Record<string, readonly string[]> = {
  'pdf-kit': ['merge', 'compress', 'split', 'images'],
  'doc-text': ['md', 'pptx-md', 'print', 'mixed-md'],
  'bank-pdf-to-excel': ['statement'],
  'image-convert': ['convert', 'crop', 'remove-details', 'watermark'],
  'qr-code': ['generate', 'read-qr', 'read-barcode', 'generate-list'],
  'media-kit': ['convert-video-to-mp4', 'trim', 'compress', 'extract-audio'],
  'sheet-kit': ['xlsx-csv', 'combine', 'clean', 'compare'],
  'text-kit': ['json-formatter', 'yaml-to-json', 'srt-to-vtt', 'compare-text-files'],
  'zip-kit': ['zip', 'unzip'],
  'file-hash': ['checksum'],
};

/** How many actions a card shows before "All N". */
export const leadCount = 4;

/** The guide the home page's closing strip links to ("How to check this yourself"). */
export const checkGuide = 'check-files-are-not-uploaded';
