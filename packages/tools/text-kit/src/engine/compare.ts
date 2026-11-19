import { diffWordsWithSpace, FILE_HEADERS_ONLY, formatPatch, structuredPatch, type StructuredPatch } from 'diff';

interface Options { ignoreWhitespace: boolean; ignoreCase: boolean; ignoreLineEndings: boolean; context: number }

const compareBudget = 10_000;
const lineLimit = 200_000;
const wordLimit = 10_000;

function countLines(text: string) {
  let count = Number(text.length > 0 && !text.endsWith('\n'));
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) {
    if (++count > lineLimit) break;
  }
  if (count > lineLimit) throw { code: 'file-too-large' };
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '=': '&#61;' };
const escape = (text: string) => text.replace(/[&<>"'=]/g, char => entities[char]!);

function changedRows(removed: string[], added: string[], timeLeft: () => number) {
  const before = removed.map(escape), after = added.map(escape);
  for (let i = 0; i < Math.min(removed.length, added.length); i++) {
    const a = removed[i]!, b = added[i]!;
    if (a.length + b.length >= wordLimit || a === b) continue;
    const words = diffWordsWithSpace(a, b, { timeout: Math.min(25, timeLeft()) });
    if (!words) continue;
    before[i] = words.filter(word => !word.added).map(word => word.removed ? '<mark>' + escape(word.value) + '</mark>' : escape(word.value)).join('');
    after[i] = words.filter(word => !word.removed).map(word => word.added ? '<mark>' + escape(word.value) + '</mark>' : escape(word.value)).join('');
  }
  return before.map(line => '<span class="removed">-' + line + '</span>\n').join('')
    + after.map(line => '<span class="added">+' + line + '</span>\n').join('');
}

function reportBody(hunks: string[][], timeLeft: () => number) {
  const output: string[] = [];
  for (const lines of hunks) {
    timeLeft();
    const removed: string[] = [], added: string[] = [];
    function flush() {
      if (removed.length || added.length) output.push(changedRows(removed, added, timeLeft));
      removed.length = 0;
      added.length = 0;
    }
    for (const line of lines) {
      if (line.startsWith('-')) removed.push(line.slice(1));
      else if (line.startsWith('+')) added.push(line.slice(1));
      else {
        flush();
        output.push(escape(line) + '\n');
      }
    }
    flush();
  }
  return output.join('');
}

function patchRows(patch: StructuredPatch) {
  return patch.hunks.map(({ oldStart, oldLines, newStart, newLines, lines }) =>
    ['@@ -' + oldStart + ',' + oldLines + ' +' + newStart + ',' + newLines + ' @@', ...lines]);
}

export function compareText(a: string, b: string, oldName: string, newName: string, options: Options) {
  countLines(a);
  countLines(b);
  const deadline = Date.now() + compareBudget;
  function timeLeft() {
    const left = deadline - Date.now();
    if (left <= 0) throw { code: 'too-different' };
    return left;
  }
  if (a === b) return;
  const filtered = options.ignoreCase || options.ignoreWhitespace
    || options.ignoreLineEndings && (a.includes('\r\n') || b.includes('\r\n'));

  // The report can hide ignored differences. The downloadable patch always
  // compares the original decoded strings so it can reproduce the second file.
  let filteredPatch: StructuredPatch | undefined;
  if (filtered) {
    // jsdiff passes ignoreCase through to its comparator even though the
    // patch option type does not list it.
    const lineOptions = {
      ignoreCase: options.ignoreCase, ignoreWhitespace: options.ignoreWhitespace,
      stripTrailingCr: options.ignoreLineEndings, context: options.context, timeout: timeLeft(),
    };
    filteredPatch = structuredPatch(oldName, newName, a, b, undefined, undefined, lineOptions);
    if (!filteredPatch) throw { code: 'too-different' };
    if (!filteredPatch.hunks.length) return;
  }
  const patch = structuredPatch(oldName, newName, a, b, undefined, undefined, {
    context: options.context, timeout: timeLeft(),
  });
  if (!patch) throw { code: 'too-different' };

  const html = '<!doctype html>\n<html><head><meta charset="utf-8">\n'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">\n'
    + '<title>' + escape(oldName) + ' / ' + escape(newName) + '</title>\n'
    + '<style>body{margin:2rem;color:#161616;background:white}pre{white-space:pre-wrap;overflow-wrap:anywhere}'
    + '.added{background:#dff4df}.removed{background:#fbe0e0}mark{background:#ffe69a;color:inherit}</style></head><body>\n'
    + '<h1>' + escape(oldName) + ' / ' + escape(newName) + '</h1><pre dir="auto">'
    + reportBody(patchRows(filteredPatch ?? patch), timeLeft) + '</pre></body></html>\n';
  const unified = formatPatch(patch, FILE_HEADERS_ONLY);
  timeLeft();
  return { patch: unified, html };
}
