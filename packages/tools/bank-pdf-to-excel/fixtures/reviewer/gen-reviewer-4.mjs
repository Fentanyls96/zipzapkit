// Independent reviewer inputs. Existing PDFs remain immutable.
// Usage: node gen-reviewer-4.mjs <repoRoot> <outDir> [--truth-only]
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [repo, out] = process.argv.slice(2);
const require = createRequire(resolve(repo, 'package.json'));
const { PDFDocument, StandardFonts } = require('@cantoo/pdf-lib');
mkdirSync(out, { recursive: true });
const us = (c) => (Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function doc(fontName = StandardFonts.Helvetica, boldName = StandardFonts.HelveticaBold) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(fontName); const bold = await pdf.embedFont(boldName);
  let page;
  return {
    pdf, bold,
    newPage() { page = pdf.addPage([612, 792]); },
    left(t, x, y, s = 9, f = font) { page.drawText(t, { x, y, size: s, font: f }); },
    right(t, xr, y, s = 9, f = font) { page.drawText(t, { x: xr - f.widthOfTextAtSize(t, s), y, size: s, font: f }); },
  };
}
const truth = [];
const truthOnly=process.argv.includes('--truth-only');
async function save(d,id,expected) {
  const path=join(out,id+'.pdf');
  if(!truthOnly && !existsSync(path))writeFileSync(path,await d.pdf.save());
  writeFileSync(join(out,id+'.json'),JSON.stringify({id,decimalConvention:'dot',rowOrder:'chronological',error:null,...expected},null,2)+'\n');
}

// ── J: card, POST date first then TRAN date, reference column, no sections, balances printed AFTER the table ──
{
  const d = await doc(StandardFonts.Courier, StandardFonts.CourierBold);
  const tx = [
    ['03/04/2026', '03/02/2026', 'LANTERN STREET BISTRO AUSTIN TX', '55432866061200013', 5820],
    ['03/06/2026', '03/05/2026', 'ONLINE PAYMENT THANK YOU', '75418236065000991', -40000],
    ['03/09/2026', '03/07/2026', 'HILL COUNTRY OUTFITTERS 512-5550188', '55432866066200456', 12999],
    ['03/13/2026', '03/12/2026', 'TOLLWAY AUTHORITY 0098812', '55432866071200031', 1475],
    ['03/18/2026', '03/17/2026', 'RETURN HILL COUNTRY OUTFITTERS', '75418236076000120', -3500],
    ['03/24/2026', '03/22/2026', 'CEDAR PARK CINEMA 14', '55432866081200777', 2650],
    ['03/30/2026', '03/30/2026', 'ANNUAL MEMBERSHIP FEE', '00000000000000000', 9500],
  ];
  const prev = 61833; const debits = tx.filter(t => t[4] > 0).reduce((s, t) => s + t[4], 0); const credits = -tx.filter(t => t[4] < 0).reduce((s, t) => s + t[4], 0);
  d.newPage();
  d.left('LONE OAK FEDERAL  -  PLATINUM CARD', 40, 750, 11, d.bold);
  d.left('Billing cycle: 03/01/2026 to 03/31/2026', 40, 734, 8); d.left('Acct ****-****-****-0931', 380, 734, 8);
  let y = 700;
  d.left('Post Date', 40, y, 8, d.bold); d.left('Tran Date', 104, y, 8, d.bold); d.left('Description', 168, y, 8, d.bold);
  d.left('Ref #', 376, y, 8, d.bold); d.right('Amount (USD)', 572, y, 8, d.bold); y -= 14;
  for (const [p, t, desc, ref, amt] of tx) {
    d.left(p, 40, y, 8); d.left(t, 104, y, 8); d.left(desc, 168, y, 8); d.left(ref, 376, y, 8);
    d.right((amt < 0 ? '-' : '') + us(amt), 572, y, 8); y -= 13;
  }
  y -= 12;
  d.left('Previous Balance', 300, y, 8); d.right(us(prev), 572, y, 8); y -= 12;
  d.left('New Balance', 300, y, 8, d.bold); d.right(us(prev + debits - credits), 572, y, 8, d.bold);
  d.left('Total Credit Line 10,000.00   Minimum Payment Due 40.00', 40, y - 20, 8);
  const iso=raw=>{const [m,d,y]=raw.split('/');return `${y}-${m}-${d}`;};
  await save(d,'J-card-postdate-first',{accountKind:'card',openingBalance:prev,closingBalance:prev+debits-credits,checkStatus:'totals-verified',rows:tx.map(([p,t,description,reference,amount])=>({
    date:iso(t),dateRaw:t,secondaryDate:iso(p),secondaryDateRaw:p,reference,description,debit:amount>0 ? amount : null,credit:amount<0 ? -amount : null,balance:null,page:1,check:'unchecked',
  }))});
  truth.push({ name: 'J-card-postdate-first', rows: 7, credits, debits, kind: 'card', rowDate: 'Tran Date (2nd column): first row 2026-03-02', expectCheck: 'totals-verified' });
}

// ── K: deposit, unusual header words, long-form dates, opening balance above the table, totals block at top right ──
{
  const d = await doc(StandardFonts.TimesRoman, StandardFonts.TimesRomanBold);
  const tx = [
    ['5 January 2026', ['Card payment - Fernhill Bakery'], -640], ['7 January 2026', ['Faster payment received', 'Wren & Alder Design Ltd'], 185000],
    ['12 January 2026', ['Standing order - Landlord M Example'], -72500], ['15 January 2026', ['Direct debit - Moorside Energy', 'Mandate 0048821'], -8830],
    ['21 January 2026', ['Cash machine - Station Road'], -6000], ['26 January 2026', ['Interest paid'], 96],
    ['29 January 2026', ['Card payment - The Paper Kite'], -2315],
  ];
  const begin = 93412; let bal = begin;
  const inn = tx.filter(t => t[2] > 0).reduce((s, t) => s + t[2], 0); const outt = -tx.filter(t => t[2] < 0).reduce((s, t) => s + t[2], 0);
  d.newPage();
  d.left('Kingfisher Building Society', 50, 750, 13, d.bold);
  d.left('Your account at a glance', 50, 730, 10);
  d.left('1 January 2026 to 31 January 2026', 50, 716);
  d.left('Total money in', 380, 730); d.right('£' + us(inn), 560, 730);
  d.left('Total money out', 380, 716); d.right('£' + us(outt), 560, 716);
  d.left('Balance at start of period', 50, 690); d.right('£' + us(begin), 300, 690);
  let y = 660;
  d.left('Day', 50, y, 8.5, d.bold); d.left('Narrative', 150, y, 8.5, d.bold); d.right('Money out', 400, y, 8.5, d.bold);
  d.right('Money in', 480, y, 8.5, d.bold); d.right('Running total', 560, y, 8.5, d.bold); y -= 16;
  for (const [date, desc, amt] of tx) {
    bal += amt;
    d.left(date, 50, y); d.left(desc[0], 150, y);
    if (amt < 0) d.right(us(amt), 400, y); else d.right(us(amt), 480, y);
    d.right(us(bal), 560, y);
    for (const e of desc.slice(1)) { y -= 11; d.left(e, 150, y); }
    y -= 15;
  }
  y -= 6; d.left('Balance at end of period', 50, y); d.right('£' + us(bal), 300, y);
  let running=begin;
  await save(d,'K-unusual-headers',{accountKind:'deposit',openingBalance:begin,closingBalance:bal,checkStatus:'passed',rows:tx.map(([raw,desc,amount])=>{
    running+=amount;
    return {date:`2026-01-${raw.split(' ')[0].padStart(2,'0')}`,dateRaw:raw,description:desc.join('\n'),debit:amount<0 ? -amount : null,credit:amount>0 ? amount : null,balance:running,page:1,check:'ok'};
  })});
  truth.push({ name: 'K-unusual-headers', rows: 7, opening: begin, closing: bal, kind: 'deposit', firstDate: '2026-01-05', expectCheck: 'passed' });
}

// ── L: no header at all, reverse chronological, ISO dates, signed amount + balance with currency code suffix ──
{
  const d = await doc();
  const chrono = [
    ['2026-04-02', 'Salary Tidewater Analytics BV', 320000], ['2026-04-03', 'Rent April Hofstraat 12', -115000], ['2026-04-07', 'Card payment Albert Markt 2231', -6412],
    ['2026-04-11', 'Card payment NS Reizigers', -2380], ['2026-04-16', 'Transfer from J. Voorbeeld', 4500], ['2026-04-22', 'Health insurance premium', -13875],
    ['2026-04-28', 'Card payment Cafe De Brug', -450],
  ];
  let bal = 87055; const rows = chrono.map(([dt, desc, amt]) => { bal += amt; return { dt, desc, amt, bal }; });
  d.newPage();
  d.left('Noordzee Bank', 50, 750, 13, d.bold);
  d.left('Transactions  April 2026', 50, 732); d.left('Available balance', 380, 732); d.right(us(bal) + ' EUR', 560, 732);
  let y = 700;
  for (const r of [...rows].reverse()) {
    d.left(r.dt, 50, y); d.left(r.desc, 130, y);
    d.right((r.amt < 0 ? '-' : '+') + us(r.amt) + ' EUR', 450, y); d.right(us(r.bal) + ' EUR', 560, y); y -= 14;
  }
  await save(d,'L-no-header-reverse',{accountKind:'deposit',openingBalance:null,closingBalance:null,rowOrder:'reverse',checkStatus:'passed',rows:[...rows].reverse().map(({dt,desc,amt,bal},i)=>({
    date:dt,dateRaw:dt,description:desc,debit:amt<0 ? -amt : null,credit:amt>0 ? amt : null,balance:bal,page:1,check:i===rows.length-1 ? 'unchecked' : 'ok',
  }))});
  truth.push({ name: 'L-no-header-reverse', rows: 7, closing: bal, order: 'reverse', firstPrinted: '2026-04-28', expectCheck: 'passed (opening not printed; first chronological row may be unchecked)' });
}
console.log(JSON.stringify(truth, null, 1));
