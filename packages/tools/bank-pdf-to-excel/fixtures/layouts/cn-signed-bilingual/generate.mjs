// A made-up statement in a layout common to Chinese retail banks: bilingual headings on several lines, a currency
// column, ONE signed amount column (thousands separators, minus sign for money out), a running balance and a
// one-line summary. Every name, number and amount here is invented by the seeded generator below.
// Run: node packages/tools/bank-pdf-to-excel/fixtures/layouts/cn-signed-bilingual/generate.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let seed = 20261117; const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const pick = list => list[Math.floor(rand() * list.length)];
const money = cents => { const sign = cents < 0 ? '-' : '', abs = Math.abs(cents); return sign + String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + String(abs % 100).padStart(2, '0'); };
const out = ['快捷支付', '银联消费', '转账汇款', '网上支付', '基金申购', '信用卡还款', '手续费', '跨行转出'], incoming = ['工资', '转账汇入', '利息', '退款', '基金赎回', '报销'];

// Rows: about three in four are money out; about one in six amounts is 1,000.00 or more.
const rows = []; let balance = 9_076_359; const day = new Date(Date.UTC(2025, 0, 6));
for (let index = 0; index < 317; index++) {
  if (rand() < 0.45) day.setUTCDate(day.getUTCDate() + 1);
  const big = rand() < 0.17, isOut = rand() < 0.76;
  let amount = big ? 100_000 + Math.floor(rand() * 2_400_000) : 100 + Math.floor(rand() * 89_900);
  if (isOut && amount > balance - 50_000) amount = Math.max(100, Math.floor(balance / 7));
  balance += isOut ? -amount : amount;
  rows.push({ date: day.toISOString().slice(0, 10), currency: 'CNY', amount: isOut ? -amount : amount, balance, summary: pick(isOut ? out : incoming) });
}

// Pages: 17 rows on the first, 25 on the others; row pitch alternates between 27 and 24 points as in the real layout.
const hex = text => '<' + [...text].map(ch => ch.codePointAt(0).toString(16).padStart(4, '0')).join('') + '>';
const cell = (x, y, text) => `BT /F1 9.75 Tf 1 0 0 1 ${x} ${y} Tm ${hex(text)} Tj ET\n`;
const heading = top => cell(36, top, '记账日期') + cell(128, top, '货币') + cell(215, top, '交易金额') + cell(323, top, '联机余额') + cell(425, top, '交易摘要')
  + cell(215, top - 15, 'Transaction') + cell(36, top - 21, 'Date') + cell(128, top - 21, 'Currency') + cell(323, top - 21, 'Balance') + cell(425, top - 21, 'Transaction Type') + cell(215, top - 27, 'Amount');
const chunks = [rows.slice(0, 17)]; for (let at = 17; at < rows.length; at += 25) chunks.push(rows.slice(at, at + 25));
const pages = chunks.map((chunk, number) => {
  let content = '', y;
  if (number === 0) {
    content += cell(258, 780.4, '示例银行交易流水') + cell(188, 761.6, 'Transaction Statement of Sample Bank') + cell(239, 743.6, `${rows[0].date} -- ${rows.at(-1).date}`)
      + cell(36, 705, '户') + cell(65, 705, '名：张三') + cell(261, 705, '账号：6200********0000') + cell(36, 687, 'Name') + cell(261, 687, 'Account No')
      + cell(36, 669, '账户类型：ALL/全币种') + cell(261, 669, '开 户 行：示例银行某某支行') + cell(36, 648, 'Account Type') + cell(261, 648, 'Sub Branch')
      + cell(36, 630, '申请时间：2026-01-02 03:04:05') + cell(261, 630, '验 证 码：00XXXX') + cell(36, 612, 'Date') + cell(261, 612, 'Verification Code')
      + heading(588);
    y = 540;
  } else { content += heading(789); y = 741; }
  chunk.forEach((row, index) => {
    content += cell(36, y, row.date) + cell(128, y, row.currency) + cell(215, y, money(row.amount)) + cell(323, y, money(row.balance)) + cell(425, y, row.summary);
    y -= index % 4 === 2 ? 24 : 27;
  });
  if (number === chunks.length - 1) content += cell(35, 81, '—'.repeat(40)) + cell(35, 69, '温馨提示：') + cell(35, 60, '1.本流水为示例数据，仅用于软件测试。');
  return content + cell(540, 30, `${number + 1}/${chunks.length}`);
});

// A minimal PDF: one Type0 font addressed by Unicode code point (Identity-H) with a ToUnicode map and no embedded
// font program, which is enough for text extraction.
const toUnicode = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfrange <0000> <FFFF> <0000> endbfrange\nendcmap CMapName currentdict /CMap defineresource pop end end';
const objects = [];
const add = body => objects.push(body);
const stream = text => `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`;
add('<< /Type /Catalog /Pages 2 0 R >>');
add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${7 + index * 2} 0 R`).join(' ')}] >>`);
add('<< /Type /Font /Subtype /Type0 /BaseFont /SampleSans /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>');
add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /SampleSans /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW 1000 /W [32 126 500] /CIDToGIDMap /Identity >>');
add('<< /Type /FontDescriptor /FontName /SampleSans /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>');
add(stream(toUnicode));
for (const content of pages) { const id = objects.length + 1; add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.275 841.875] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`); add(stream(content)); }
let pdf = '%PDF-1.4\n'; const offsets = [];
objects.forEach((body, index) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${index + 1} 0 obj\n${body}\nendobj\n`; });
const xref = Buffer.byteLength(pdf);
pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(join(here, 'statement.pdf'), pdf);
writeFileSync(join(here, 'expected.json'), JSON.stringify({ note: 'Invented data. Amounts in minor units; a negative amount is money out.', pages: pages.length, rows }, null, 1) + '\n');
console.log(`${rows.length} rows on ${pages.length} pages`);
