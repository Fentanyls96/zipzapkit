/** Rich Text Format to Markdown. RTF is a stream of groups, control words and text bytes; this reader keeps
 * paragraphs, headings, bold and italic, lists, tables and web links, and skips pictures, objects and metadata. */
import { mdEscape } from './text.js';

interface Run { text: string; bold: boolean; italic: boolean; link: string; size: number }
interface Paragraph { runs: Run[]; style: number; outline: number; list: boolean; level: number; marker: string; cell: boolean }
interface State { bold: boolean; italic: boolean; hidden: boolean; size: number; codepage: number; uc: number; skip: boolean; dest: '' | 'font' | 'style' | 'inst' | 'marker'; link: string; field: Field | undefined; font: number; styleId: number }
interface Field { inst: string }

const DEPTH = 500;
const charsets: Record<number, number> = { 0: 1252, 77: 10000, 128: 932, 129: 949, 130: 1361, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 222: 874, 238: 1250 };
const labels: Record<number, string> = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 874: 'windows-874', 10000: 'macintosh', 65001: 'utf-8' };
const decoders = new Map<number, TextDecoder>();
function decoder(codepage: number) {
  let found = decoders.get(codepage);
  if (!found) { try { found = new TextDecoder(labels[codepage] ?? `windows-${codepage}`); } catch { found = new TextDecoder('windows-1252'); } decoders.set(codepage, found); }
  return found;
}
/** Destinations whose content is never document text. */
const ignored = new Set(['colortbl', 'info', 'pict', 'object', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'footnote', 'annotation', 'themedata', 'colorschememapping', 'datastore', 'latentstyles', 'generator', 'xmlnstbl', 'listtable', 'listoverridetable', 'rsidtbl', 'mmathPr', 'nonshppict', 'shp', 'shpinst', 'shppict', 'template', 'operator', 'author', 'title', 'subject', 'keywords', 'comment', 'doccomm', 'bkmkstart', 'bkmkend', 'filetbl', 'revtbl', 'pgdsctbl', 'fldtype', 'ftnsep', 'ftnsepc', 'aftnsep', 'aftnsepc', 'wgrffmtfilter', 'expandedcolortbl', 'falt', 'panose', 'pnseclvl', 'atnid', 'atnauthor', 'xe', 'tc', 'private', 'userprops', 'passwordhash', 'do']);
/** Paragraph-level words inside a list marker group describe the marker, not the paragraph. */
const paragraphWords = new Set(['pard', 'par', 's', 'ls', 'ilvl', 'intbl', 'outlinelevel', 'cell', 'row', 'trowd', 'sect', 'page', 'nestcell', 'nestrow']);
const symbols: Record<string, string> = { emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', tab: '\t', emspace: ' ', enspace: ' ', qmspace: ' ', line: '\n', lbr: '\n' };

export function rtfToMarkdown(bytes: Uint8Array, table: (rows: string[][]) => string): string {
  const head = String.fromCharCode(...bytes.subarray(0, 5));
  if (head !== '{\\rtf') throw { code: 'document-invalid' };
  const fonts = new Map<number, number>(), styles = new Map<number, string>();
  const paragraphs: (Paragraph | { rows: string[][] })[] = [];
  let state: State = { bold: false, italic: false, hidden: false, size: 24, codepage: 1252, uc: 1, skip: false, dest: '', link: '', field: undefined, font: -1, styleId: 0 };
  const stack: State[] = [];
  let defaultCodepage = 1252, paragraph: Paragraph = fresh(), pending: number[] = [], pendingPage = 1252, skipChars = 0, destText = '';
  let style = 0, outline = -1, list = false, level = 0, inTable = false, cells: string[] = [], rows: string[][] = [], cellParts: string[] = [];
  function fresh(): Paragraph { return { runs: [], style: 0, outline: -1, list: false, level: 0, marker: '', cell: false }; }

  const flushBytes = () => { if (!pending.length) return; const text = decoder(pendingPage).decode(new Uint8Array(pending)); pending = []; emit(text); };
  function emit(text: string) {
    if (!text || state.skip) return;
    if (state.dest === 'font' || state.dest === 'style' || state.dest === 'inst' || state.dest === 'marker') { destText += text; if (state.dest === 'inst' && state.field) state.field.inst += text; return; }
    if (state.hidden) return;
    const last = paragraph.runs.at(-1);
    if (last && last.bold === state.bold && last.italic === state.italic && last.link === state.link && last.size === state.size) last.text += text;
    else paragraph.runs.push({ text, bold: state.bold, italic: state.italic, link: state.link, size: state.size });
  }
  const closeTable = () => { if (rows.length) paragraphs.push({ rows }); rows = []; };
  function endParagraph(cellEnd = false) {
    flushBytes();
    const done = paragraph; paragraph = fresh();
    done.style = style; done.outline = outline; done.list = list || !!done.marker; done.level = level;
    if (inTable || cellEnd) { const text = inline(done.runs, false); if (text) cellParts.push(text); if (cellEnd) { cells.push(cellParts.join('<br>')); cellParts = []; } return; }
    closeTable();
    if (done.runs.some(run => run.text.trim())) paragraphs.push(done);
  }
  function endRow() { flushBytes(); if (cellParts.length) { cells.push(cellParts.join('<br>')); cellParts = []; } if (cells.length) rows.push(cells); cells = []; inTable = false; paragraph = fresh(); }

  let i = 0;
  const length = bytes.length;
  while (i < length) {
    const byte = bytes[i]!;
    if (byte === 0x7b) { // {
      flushBytes(); if (stack.length >= DEPTH) throw { code: 'document-invalid' };
      stack.push(state); state = { ...state, field: state.field }; i++; continue;
    }
    if (byte === 0x7d) { // }
      flushBytes();
      const closing = state, parent = stack.pop(); if (!parent) break;
      if (closing.dest === 'font' && parent.dest !== 'font') { /* font table closed */ }
      if (closing.dest === 'marker' && parent.dest !== 'marker') { paragraph.marker = destText.trim() || '•'; destText = ''; }
      if (closing.dest === 'style' && parent.dest === 'style' && closing !== parent) { const name = destText.replace(/;\s*$/, '').trim(); if (name) styles.set(closing.styleId, name); destText = ''; }
      if (closing.dest === 'font' && parent.dest === 'font') destText = '';
      state = parent; i++; continue;
    }
    if (byte === 0x5c) { // backslash
      const next = bytes[i + 1];
      if (next === undefined) break;
      if (next === 0x27) { // \'hh
        const value = parseInt(String.fromCharCode(bytes[i + 2] ?? 48, bytes[i + 3] ?? 48), 16); i += 4;
        if (skipChars > 0) { skipChars--; continue; }
        if (state.skip || Number.isNaN(value)) continue;
        if (pending.length && pendingPage !== state.codepage) flushBytes();
        pendingPage = state.codepage; pending.push(value); continue;
      }
      if (!((next >= 0x61 && next <= 0x7a) || (next >= 0x41 && next <= 0x5a))) { // control symbol
        i += 2;
        if (next === 0x2a) { flushBytes(); state.skip = true; state.dest = ''; continue; } // \* : skipped unless the next word is known
        if (skipChars > 0 && next !== 0x0a && next !== 0x0d) { skipChars--; continue; }
        if (next === 0x5c || next === 0x7b || next === 0x7d) { flushBytes(); emit(String.fromCharCode(next)); }
        else if (next === 0x7e) { flushBytes(); emit(' '); }
        else if (next === 0x5f) { flushBytes(); emit('-'); }
        else if (next === 0x0a || next === 0x0d) { endParagraph(); }
        continue;
      }
      let end = i + 1; while (end < length && ((bytes[end]! >= 0x61 && bytes[end]! <= 0x7a) || (bytes[end]! >= 0x41 && bytes[end]! <= 0x5a)) && end - i < 34) end++;
      const word = String.fromCharCode(...bytes.subarray(i + 1, end));
      let numberEnd = end; if (bytes[numberEnd] === 0x2d) numberEnd++; while (numberEnd < length && bytes[numberEnd]! >= 0x30 && bytes[numberEnd]! <= 0x39 && numberEnd - end < 11) numberEnd++;
      const hasNumber = numberEnd > end && !(numberEnd === end + 1 && bytes[end] === 0x2d), value = hasNumber ? parseInt(String.fromCharCode(...bytes.subarray(end, numberEnd)), 10) : NaN;
      i = hasNumber ? numberEnd : end; if (bytes[i] === 0x20) i++;
      if (word === 'bin') { if (hasNumber && value > 0) i += value; continue; }
      if (word === 'u') { // \uN: one UTF-16 unit, followed by \ucN fallback characters to skip
        if (!state.skip && hasNumber) { flushBytes(); emit(String.fromCharCode(value < 0 ? value + 65536 : value)); }
        skipChars = state.uc; continue;
      }
      flushBytes(); skipChars = 0;
      const on = !hasNumber || value !== 0;
      // A group opened with \* is skipped unless its destination is one this reader uses.
      if (state.skip && stack.at(-1)?.skip !== true) { if (word === 'fldinst') { state.skip = false; state.dest = 'inst'; destText = ''; continue; } if (word === 'ud') { state.skip = false; continue; } if (word === 'listtext' || word === 'pntext') { state.skip = false; state.dest = 'marker'; destText = ''; continue; } continue; }
      if (state.skip) continue;
      if (state.dest === 'marker' && paragraphWords.has(word)) continue;
      switch (word) {
        case 'fonttbl': state.dest = 'font'; destText = ''; break;
        case 'stylesheet': state.dest = 'style'; destText = ''; break;
        case 'fldinst': state.dest = 'inst'; destText = ''; break;
        case 'listtext': case 'pntext': state.dest = 'marker'; destText = ''; break;
        case 'field': state.field = { inst: '' }; break;
        case 'fldrslt': { const target = /HYPERLINK\s+(?:\\l\s+)?"([^"]+)"/.exec(state.field?.inst ?? '')?.[1] ?? ''; state.link = /^(?:https?:|mailto:)/i.test(target) ? target : ''; state.dest = ''; break; }
        case 'upr': break;
        case 'ansicpg': if (hasNumber) { defaultCodepage = value; if (state.font < 0) state.codepage = value; } break;
        case 'uc': if (hasNumber) state.uc = Math.max(0, Math.min(value, 8)); break;
        case 'f': if (hasNumber) { state.font = value; if (state.dest !== 'font') state.codepage = fonts.get(value) ?? defaultCodepage; } break;
        case 'fcharset': if (state.dest === 'font' && hasNumber && state.font >= 0) { const page = value === 1 ? defaultCodepage : charsets[value]; if (page) fonts.set(state.font, page); } break;
        case 'cpg': if (state.dest === 'font' && hasNumber && state.font >= 0) fonts.set(state.font, value); break;
        case 's': if (hasNumber) { if (state.dest === 'style') state.styleId = value; else style = value; } break;
        case 'b': state.bold = on; break;
        case 'i': state.italic = on; break;
        case 'v': state.hidden = on; break;
        case 'fs': if (hasNumber && value > 0) state.size = value; break;
        case 'plain': state.bold = false; state.italic = false; state.hidden = false; state.size = 24; break;
        case 'pard': style = 0; outline = -1; list = false; level = 0; if (inTable && !cells.length && !cellParts.length && !paragraph.runs.length) inTable = false; break;
        case 'outlinelevel': if (hasNumber) outline = value; break;
        case 'ls': if (hasNumber && value > 0) list = true; break;
        case 'ilvl': if (hasNumber) level = Math.max(0, Math.min(value, 8)); break;
        case 'intbl': inTable = true; break;
        case 'trowd': inTable = true; break;
        case 'cell': case 'nestcell': inTable = true; endParagraph(true); break;
        case 'row': case 'nestrow': endRow(); break;
        case 'par': case 'sect': case 'page': endParagraph(); break;
        default:
          if (ignored.has(word)) { state.skip = true; break; }
          if (symbols[word] !== undefined && state.dest !== 'font' && state.dest !== 'style') emit(symbols[word]!);
      }
      continue;
    }
    i++;
    if (byte === 0x0a || byte === 0x0d || byte === 0) continue;
    if (skipChars > 0) { skipChars--; continue; }
    if (state.skip) continue;
    if (pending.length && pendingPage !== state.codepage) flushBytes();
    pendingPage = state.codepage; pending.push(byte);
  }
  flushBytes(); if (cells.length || cellParts.length) endRow(); endParagraph(); closeTable();

  // Headings come from the document's heading styles or outline levels; without those, from clearly larger type.
  const weight = new Map<number, number>();
  for (const item of paragraphs) if (!('rows' in item)) for (const run of item.runs) weight.set(run.size, (weight.get(run.size) ?? 0) + run.text.length);
  const body = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 24;
  const styled = [...styles.values()].some(name => /^heading \d$/i.test(name));
  const out: string[] = [];
  let listOpen = '';
  for (const item of paragraphs) {
    if ('rows' in item) { const text = table(item.rows); if (text) out.push(text); listOpen = ''; continue; }
    // Some writers store a list item as plain text: a tab, the bullet or number, and another tab.
    if (!item.list && item.runs[0]) { const typed = /^\s*(?:([•◦▪‣·])\s+|\t(\d{1,4}[.)]?)\t)/.exec(item.runs[0].text); if (typed) { item.list = true; item.marker = typed[1] ?? typed[2]!; item.runs[0].text = item.runs[0].text.slice(typed[0].length); } }
    const plain = item.runs.map(run => run.text).join('').replace(/\s+/g, ' ').trim();
    const name = styles.get(item.style) ?? '', named = /^heading (\d)$/i.exec(name)?.[1];
    let heading = named ? Number(named) : /^title$/i.test(name) ? 1 : item.outline >= 0 && item.outline < 6 ? item.outline + 1 : 0;
    if (!heading && !styled && !item.list && plain.length <= 120) {
      const size = Math.min(...item.runs.filter(run => run.text.trim()).map(run => run.size)), ratio = size / body;
      heading = ratio >= 1.7 ? 1 : ratio >= 1.35 ? 2 : ratio >= 1.15 ? 3 : 0;
    }
    if (heading) { out.push('#'.repeat(Math.min(heading, 6)) + ' ' + mdEscape(plain)); listOpen = ''; continue; }
    const text = inline(item.runs, true); if (!text) continue;
    if (item.list) {
      const ordered = /^(\d{1,4})[.)]?$/.exec(item.marker), line = '  '.repeat(item.level) + (ordered ? `${ordered[1]}. ` : '- ') + text.replace(/\n/g, ' ');
      // Items of one list sit on consecutive lines; a change between bullets and numbers at the top level starts a new list.
      const kind = ordered ? 'ordered' : 'bullet';
      if (listOpen && (item.level > 0 || listOpen === kind)) out[out.length - 1] += '\n' + line; else out.push(line);
      if (item.level === 0 || !listOpen) listOpen = kind; continue;
    }
    out.push(text.replace(/\n/g, '\\\n')); listOpen = '';
  }
  return out.join('\n\n');
}

/** Runs to inline Markdown. Emphasis markers hug the words, so spaces stay outside them. */
function inline(runs: Run[], breaks: boolean): string {
  let out = '';
  for (const run of runs) {
    const raw = run.text.replace(/\t/g, ' ').replace(/[^\S\n]+/g, ' '), core = raw.trim();
    if (!core) { out += raw.includes('\n') ? '\n' : raw ? ' ' : ''; continue; }
    const lead = raw.slice(0, raw.length - raw.trimStart().length), tail = raw.slice(raw.trimEnd().length);
    let text = mdEscape(core);
    if (run.bold && run.italic) text = `***${text}***`; else if (run.bold) text = `**${text}**`; else if (run.italic) text = `*${text}*`;
    if (run.link) text = `[${text}](${run.link.replace(/[()\s]/g, char => encodeURIComponent(char).replace(/\(/g, '%28').replace(/\)/g, '%29'))})`;
    out += lead + text + tail;
  }
  out = out.replace(/ *\n */g, '\n').replace(/ {2,}/g, ' ').trim();
  return breaks ? out : out.replace(/\n/g, '<br>');
}
