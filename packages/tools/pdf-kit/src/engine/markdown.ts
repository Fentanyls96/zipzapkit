/** PDF text to Markdown. A PDF stores positioned glyph runs, not structure, so structure is inferred:
 * runs become lines by baseline, lines become headings by size, list items by their marker,
 * tables by aligned columns over consecutive lines, and paragraphs by spacing. */
export interface TextRun { str: string; x: number; y: number; width: number; size: number }
export interface TextPage { width: number; height: number; runs: TextRun[] }
interface Line { y: number; x: number; right: number; size: number; text: string; cells: Cell[]; page: number }
interface Cell { x: number; right: number; text: string }

const escape = (text: string) => text.replace(/[\\`*_[\]<>#|]/g, '\\$&');
const bullet = /^\s*(?:[•◦▪▫■□●○‣⁃∙·–—-]|•)\s+(.*)$/, ordered = /^\s*(\d{1,3})[.)]\s+(.*)$/;

function lines(page: TextPage, index: number): Line[] {
  const runs = page.runs.filter(run => run.str.trim() && Number.isFinite(run.x) && Number.isFinite(run.y) && run.size > 0).sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextRun[][] = [];
  for (const run of runs) {
    const row = rows.at(-1), base = row?.[0];
    // Same baseline within a third of the smaller glyph size: superscripts and mixed sizes stay on their line.
    if (row && base && Math.abs(base.y - run.y) <= Math.min(base.size, run.size) * 0.35) row.push(run); else rows.push([run]);
  }
  return rows.map(row => {
    row.sort((a, b) => a.x - b.x);
    const size = [...row].sort((a, b) => b.str.length - a.str.length)[0]!.size, cells: Cell[] = [];
    let text = '', end = -Infinity;
    for (const run of row) {
      const gap = run.x - end, value = run.str.replace(/\s+/g, ' ');
      // A gap wider than about three spaces separates columns; a small positive gap is a word space.
      if (!cells.length || gap > Math.max(size * 1.6, 14)) { cells.push({ x: run.x, right: run.x + run.width, text: value.trimStart() }); text += (text ? '   ' : '') + value.trimStart(); }
      else { const joiner = gap > size * 0.18 && !/\s$/.test(text) && !/^\s/.test(value) ? ' ' : ''; cells.at(-1)!.text += joiner + value; cells.at(-1)!.right = Math.max(cells.at(-1)!.right, run.x + run.width); text += joiner + value; }
      end = Math.max(end, run.x + run.width);
    }
    for (const item of cells) item.text = item.text.trim();
    return { y: row[0]!.y, x: row[0]!.x, right: end, size, text: text.trim(), cells: cells.filter(item => item.text), page: index };
  }).filter(line => line.text);
}

/** The size most characters are set in is the body size; headings are measured against it. */
function bodySize(all: Line[]) {
  const weight = new Map<number, number>();
  for (const line of all) { const key = Math.round(line.size * 2) / 2; weight.set(key, (weight.get(key) ?? 0) + line.text.length); }
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
}
/** Running heads, feet and page numbers repeat at the same height across pages:
 * on both pages of a two-page file, on most pages of a longer one. */
function furniture(pages: TextPage[], all: Line[][]) {
  const seen = new Map<string, number>(), drop = new Set<Line>();
  const key = (line: Line, page: TextPage) => `${Math.round(line.y / 4)}|${line.text.replace(/\d+/g, '#')}`;
  const edge = (line: Line, page: TextPage) => line.y > page.height * 0.9 || line.y < page.height * 0.1;
  all.forEach((list, i) => list.forEach(line => { if (edge(line, pages[i]!)) seen.set(key(line, pages[i]!), (seen.get(key(line, pages[i]!)) ?? 0) + 1); }));
  all.forEach((list, i) => list.forEach(line => {
    if (!edge(line, pages[i]!)) return;
    if (/^(?:page\s+)?\d{1,4}(?:\s*(?:\/|of)\s*\d{1,4})?$/i.test(line.text) || (seen.get(key(line, pages[i]!)) ?? 0) >= (pages.length === 2 ? 2 : Math.max(3, Math.ceil(pages.length * 0.6)))) drop.add(line);
  }));
  return drop;
}
/** Place each cell of a row in a column band: the band it overlaps most, else the nearest edge.
 * Left, right and centre aligned columns all pass; a cell that fits no band ends the table. */
function place(row: Line, bands: { x: number; right: number }[]): number[] | undefined {
  const used: number[] = [];
  for (const item of row.cells) {
    let best = -1, score = 0;
    bands.forEach((band, index) => { const overlap = Math.min(item.right, band.right) - Math.max(item.x, band.x); if (overlap > score) { score = overlap; best = index; } });
    if (best < 0) { let distance = row.size * 1.5; bands.forEach((band, index) => { const d = Math.min(Math.abs(item.x - band.x), Math.abs(item.right - band.right)); if (d < distance) { distance = d; best = index; } }); }
    if (best < 0 || (used.length && best <= used.at(-1)!)) return;
    used.push(best);
  }
  return used;
}
function tableBlock(list: Line[], start: number): number[][] | undefined {
  const first = list[start]!; if (first.cells.length < 2) return;
  const bands = first.cells.map(item => ({ x: item.x, right: item.right })), placed: number[][] = [first.cells.map((_, index) => index)];
  for (let end = start + 1; end < list.length; end++) {
    const line = list[end]!, previous = list[end - 1]!;
    if (line.page !== previous.page || previous.y - line.y > Math.max(previous.size, line.size) * 3.2 || line.cells.length < 2) break;
    const columns = place(line, bands); if (!columns) break;
    // Bands widen to the cells seen so far, without ever touching a neighbour.
    columns.forEach((column, index) => { const band = bands[column]!, item = line.cells[index]!, left = bands[column - 1]?.right ?? -Infinity, right = bands[column + 1]?.x ?? Infinity; band.x = Math.max(left + 1, Math.min(band.x, item.x)); band.right = Math.min(right - 1, Math.max(band.right, item.right)); });
    placed.push(columns);
  }
  return placed.length >= 3 ? placed : undefined;
}

export function pagesToMarkdown(pages: TextPage[]): string {
  const perPage = pages.map((page, index) => lines(page, index)), drop = furniture(pages, perPage);
  const list = perPage.flat().filter(line => !drop.has(line)), body = bodySize(list), out: string[] = [];
  let paragraph = '', last: Line | undefined;
  const flush = () => { if (paragraph.trim()) out.push(paragraph.trim()); paragraph = ''; };
  for (let i = 0; i < list.length; i++) {
    const line = list[i]!, placed = tableBlock(list, i);
    if (placed) {
      flush(); const width = list[i]!.cells.length;
      const grid = placed.map((columns, row) => { const cells = Array<string>(width).fill(''); columns.forEach((column, index) => { cells[column] = escape(list[i + row]!.cells[index]!.text); }); return cells; });
      out.push(['| ' + grid[0]!.join(' | ') + ' |', '| ' + grid[0]!.map(() => '---').join(' | ') + ' |', ...grid.slice(1).map(row => '| ' + row.join(' | ') + ' |')].join('\n'));
      i += placed.length - 1; last = undefined; continue;
    }
    const ratio = line.size / body, short = line.text.length <= 120;
    const level = short && ratio >= 1.7 ? 1 : short && ratio >= 1.35 ? 2 : short && ratio >= 1.15 ? 3 : 0;
    const item = bullet.exec(line.text), numbered = item ? null : ordered.exec(line.text);
    if (level) { flush(); out.push('#'.repeat(level) + ' ' + escape(line.text)); last = undefined; continue; }
    if (item || numbered) { flush(); paragraph = (item ? '- ' : `${numbered![1]}. `) + escape((item ? item[1] : numbered![2])!); last = line; continue; }
    const gap = last ? last.y - line.y : 0, samePage = !!last && last.page === line.page;
    // New paragraph: a clear vertical gap, a size change, or a page turn after a line that ended its sentence.
    const breakHere = !last || Math.abs(last.size - line.size) > 0.6 || (samePage ? gap > Math.max(last.size, line.size) * 1.75 || gap < 0 : /[.!?:;。！？]["')\]]?$/.test(last.text));
    if (breakHere) { flush(); paragraph = escape(line.text); }
    else if (/[A-Za-zÀ-ÿ]-$/.test(paragraph) && /^[a-zà-ÿ]/.test(line.text)) paragraph = paragraph.slice(0, -1) + escape(line.text);
    else paragraph += (/[　-鿿＀-￯]$/.test(paragraph) && /^[　-鿿＀-￯]/.test(line.text) ? '' : ' ') + escape(line.text);
    last = line;
  }
  flush();
  // Consecutive list items read as one list.
  return out.join('\n\n').replace(/^(- .*)\n\n(?=- )/gm, '$1\n').replace(/^(\d+\. .*)\n\n(?=\d+\. )/gm, '$1\n').trim() + '\n';
}
