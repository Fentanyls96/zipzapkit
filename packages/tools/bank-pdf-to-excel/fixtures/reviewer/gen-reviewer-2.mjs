// Independent reviewer statements. Existing PDFs remain immutable.
// Usage: node holdout.mjs <repoRoot> <outDir>
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [repo, out] = process.argv.slice(2);
const require = createRequire(resolve(repo, 'package.json'));
const { PDFDocument, StandardFonts } = require('@cantoo/pdf-lib');
mkdirSync(out, { recursive: true });

const us = (c) => (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const de = (c) => (Math.abs(c) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function doc(size = [612, 792]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  let page;
  return {
    pdf, bold,
    newPage() { page = pdf.addPage(size); },
    left(t, x, y, s = 9.5, f = font) { page.drawText(t, { x, y, size: s, font: f }); },
    right(t, xr, y, s = 9.5, f = font) { page.drawText(t, { x: xr - f.widthOfTextAtSize(t, s), y, size: s, font: f }); },
  };
}
const truth = [];
const truthOnly = process.argv.includes('--truth-only');
async function save(d, id, expected) {
  const path=join(out, id+'.pdf');
  if(!truthOnly && !existsSync(path))writeFileSync(path,await d.pdf.save());
  writeFileSync(join(out,id+'.json'),JSON.stringify({id,decimalConvention:'dot',rowOrder:'chronological',error:null,...expected},null,2)+'\n');
}


// ── D: credit-union style. "Mon DD" dates, $ prefixes, Previous/New Balance rows, period as numeric range ──
{
  const d = await doc();
  const tx = [
    ['Jan 02', ['POS Debit Greenleaf Pharmacy #204', 'Dayton OH'], -2318], ['Jan 05', ['Direct Deposit Brightwater Mfg Payroll'], 164233],
    ['Jan 06', ['Share Transfer to 0002 Savings'], -30000], ['Jan 08', ['Bill Pay Tri-County Gas & Electric', 'Conf 88213390'], -11876],
    ['Jan 12', ['Check 2208'], -42500], ['Jan 15', ['ATM Deposit 1st & Vine Branch'], 20000],
    ['Jan 19', ['Direct Deposit Brightwater Mfg Payroll'], 164233], ['Jan 21', ['POS Debit Hardware Depot 0071', 'Kettering OH'], -8954],
    ['Jan 27', ['Dividend'], 41], ['Jan 30', ['Mortgage Pmt Loan 0015'], -121000],
  ];
  const begin = 318802; let bal = begin;
  d.newPage();
  d.left('Three Rivers Community Credit Union', 54, 748, 13, d.bold);
  d.left('Member Statement', 54, 730, 10); d.left('Statement Period: 01/01/2026 - 01/31/2026', 360, 730);
  d.left('Member Number: 0048812', 360, 716);
  d.left('SHARE DRAFT CHECKING  ID 0001', 54, 690, 10, d.bold);
  let y = 672;
  d.left('Date', 54, y, 8.5, d.bold); d.left('Transaction Description', 104, y, 8.5, d.bold);
  d.right('Debit', 410, y, 8.5, d.bold); d.right('Credit', 485, y, 8.5, d.bold); d.right('Balance', 560, y, 8.5, d.bold); y -= 15;
  d.left('Jan 01', 54, y); d.left('Previous Balance', 104, y); d.right('$' + us(begin), 560, y); y -= 15;
  for (const [date, desc, amt] of tx) {
    bal += amt;
    d.left(date, 54, y); d.left(desc[0], 104, y);
    if (amt < 0) d.right('$' + us(amt), 410, y); else d.right('$' + us(amt), 485, y);
    d.right('$' + us(bal), 560, y);
    for (const e of desc.slice(1)) { y -= 11; d.left(e, 104, y); }
    y -= 15;
  }
  d.left('Jan 31', 54, y); d.left('New Balance', 104, y); d.right('$' + us(bal), 560, y);
  d.left('Annual Percentage Yield Earned 0.05% from 01/01/2026 through 01/31/2026', 54, y - 30, 8);
  let running=begin;
  await save(d,'D-credit-union',{accountKind:'deposit',openingBalance:begin,closingBalance:bal,checkStatus:'passed',rows:tx.map(([raw,desc,amount])=>{
    running+=amount;
    return {date:`2026-01-${raw.slice(-2)}`,dateRaw:raw,description:desc.join('\n'),debit:amount<0 ? -amount : null,credit:amount>0 ? amount : null,balance:running,page:1,check:'ok'};
  })});
  truth.push({ name: 'D-credit-union', rows: 10, opening: begin, closing: bal, firstDate: '2026-01-02', lastDate: '2026-01-30', expectCheck: 'passed' });
}

// ── E: card statement. Two date columns + reference number, sections, year rollover, no running balance ──
{
  const d = await doc();
  const pay = [['12/28', '12/29', '74400215362000111', 'PAYMENT - THANK YOU', -25000], ['01/03', '01/05', '74400216005000342', 'CREDIT ALDER HOME GOODS RETURN', -4312]];
  const buy = [['12/14', '12/15', '24400215348000771', 'SUNRISE DINER PORTLAND OR', 2745], ['12/19', '12/20', '24400215353000102', 'NORTHLINE AIR 0062300112233 PORTLAND OR', 31840],
    ['12/24', '12/26', '24400215358000915', 'ALDER HOME GOODS 1182 BEAVERTON OR', 12999], ['12/31', '01/02', '24400215365000233', 'METRO PARKING GARAGE 14', 1800],
    ['01/04', '01/05', '24400216004000518', 'CEDAR STREAM MUSIC SUBSCRIPTION', 1099], ['01/09', '01/10', '24400216009000007', 'FIELD & FORK GROCERY PORTLAND OR', 8856]];
  d.newPage();
  d.left('Cascade Summit Card Services', 54, 748, 13, d.bold);
  d.left('Account ending in 4417', 54, 730); d.left('December 12, 2025 - January 11, 2026', 380, 730);
  d.left('Account Summary', 54, 700, 10, d.bold);
  const prev = 61240; const pTot = pay.reduce((s, r) => s + r[4], 0); const bTot = buy.reduce((s, r) => s + r[4], 0);
  [['Previous Balance', '$' + us(prev)], ['Payments and Other Credits', '-$' + us(pTot)], ['Purchases and Adjustments', '$' + us(bTot)],
    ['Fees Charged', '$0.00'], ['Interest Charged', '$0.00'], ['New Balance Total', '$' + us(prev + pTot + bTot)]]
    .forEach(([l, v], i) => { d.left(l, 54, 684 - i * 13); d.right(v, 300, 684 - i * 13); });
  let y = 590;
  d.left('Transactions', 54, y, 10, d.bold); y -= 16;
  d.left('Trans', 54, y + 9, 8, d.bold); d.left('Date', 54, y, 8, d.bold); d.left('Post', 100, y + 9, 8, d.bold); d.left('Date', 100, y, 8, d.bold);
  d.left('Reference Number', 146, y, 8, d.bold); d.left('Description', 260, y, 8, d.bold); d.right('Amount', 560, y, 8, d.bold); y -= 16;
  const sect = (title, items, totalLabel) => {
    d.left(title, 54, y, 9.5, d.bold); y -= 14;
    for (const [t, p, ref, desc, amt] of items) {
      d.left(t, 54, y); d.left(p, 100, y); d.left(ref, 146, y); d.left(desc, 260, y);
      d.right((amt < 0 ? '-' : '') + '$' + us(amt), 560, y); y -= 13;
    }
    const tot = items.reduce((s, r) => s + r[4], 0);
    d.left(totalLabel, 146, y, 9.5, d.bold); d.right((tot < 0 ? '-' : '') + '$' + us(tot), 560, y, 9.5, d.bold); y -= 24;
  };
  sect('Payments and Other Credits', pay, 'TOTAL PAYMENTS AND OTHER CREDITS FOR THIS PERIOD');
  sect('Purchases and Adjustments', buy, 'TOTAL PURCHASES AND ADJUSTMENTS FOR THIS PERIOD');
  const iso=raw=>`${raw.startsWith('12') ? '2025' : '2026'}-${raw.replace('/','-')}`;
  await save(d,'E-card-sections',{accountKind:'card',openingBalance:prev,closingBalance:prev+pTot+bTot,checkStatus:'totals-verified',rows:[...pay,...buy].map(([t,p,reference,description,amount])=>({
    date:iso(t),dateRaw:t,secondaryDate:iso(p),secondaryDateRaw:p,reference,description,debit:amount>0 ? amount : null,credit:amount<0 ? -amount : null,balance:null,page:1,check:'unchecked',
  }))});
  truth.push({ name: 'E-card-sections', rows: 8, credits: -pTot, debits: bTot, dates: 'Dec rows 2025, Jan rows 2026', expectCheck: 'totals verified (not row-by-row)' });
}

// ── F: A4, DD.MM.YY, decimal comma with trailing +/- sign, money on LAST line of entry ──
{
  const d = await doc([595, 842]);
  const tx = [
    ['02.02.26', ['Kartenzahlung', 'BAECKEREI AM MARKT 1402'], -685], ['03.02.26', ['Gehalt Februar', 'NORDWIND LOGISTIK GMBH'], 285000],
    ['05.02.26', ['Dauerauftrag Miete', 'HAUSVERWALTUNG LINDE', 'REF 2026-02-0115'], -98000], ['10.02.26', ['Lastschrift', 'STADTWERKE 300.118.22'], -12490],
    ['16.02.26', ['Geldautomat 16.02. 14:05'], -20000], ['20.02.26', ['Gutschrift', 'ERSTATTUNG 12,50 EUR VERSAND'], 1250],
    ['27.02.26', ['Kartenzahlung', 'BUCHHANDLUNG SEITENWEISE'], -3498],
  ];
  const begin = 154310; let bal = begin;
  d.newPage();
  d.left('Elbtal Direktbank', 50, 800, 13, d.bold);
  d.left('Account statement 2/2026', 50, 782); d.left('IBAN DE00 1234 5678 0000 1122 33', 330, 782);
  d.left('Statement from 01.02.2026 to 28.02.2026', 50, 768);
  let y = 735;
  d.left('Booking date', 50, y, 8.5, d.bold); d.left('Text', 130, y, 8.5, d.bold); d.right('Amount (EUR)', 450, y, 8.5, d.bold); d.right('Balance (EUR)', 545, y, 8.5, d.bold); y -= 16;
  d.left('Previous balance', 130, y); d.right(de(begin) + ' +', 545, y); y -= 16;
  for (const [date, desc, amt] of tx) {
    bal += amt;
    d.left(date, 50, y); d.left(desc[0], 130, y);
    for (const e of desc.slice(1)) { y -= 11; d.left(e, 130, y); }
    d.right(de(amt) + (amt < 0 ? ' -' : ' +'), 450, y); d.right(de(bal) + ' +', 545, y);
    y -= 16;
  }
  d.left('New balance', 130, y, 9.5, d.bold); d.right(de(bal) + ' +', 545, y, 9.5, d.bold);
  let running=begin;
  await save(d,'F-decimal-comma-lastline',{accountKind:'deposit',decimalConvention:'comma',openingBalance:begin,closingBalance:bal,checkStatus:'passed',rows:tx.map(([raw,desc,amount])=>{
    running+=amount;
    return {date:`2026-02-${raw.slice(0,2)}`,dateRaw:raw,description:desc.join('\n'),debit:amount<0 ? -amount : null,credit:amount>0 ? amount : null,balance:running,page:1,check:'ok'};
  })});
  truth.push({ name: 'F-decimal-comma-lastline', rows: 7, opening: begin, closing: bal, firstDate: '2026-02-02', expectCheck: 'passed' });
}

console.log(JSON.stringify(truth, null, 1));
