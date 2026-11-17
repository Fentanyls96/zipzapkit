// Independent reviewer inputs. Existing PDFs remain immutable.
// Usage: node holdout2.mjs <repoRoot> <outDir>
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

// ── G: card, one header, titled sections WITHOUT totals, single date, period as MM/DD/YY range ──
{
  const d = await doc();
  const pay = [['01/21', 'Payment Thank You - Web', -15000], ['01/30', 'OAKRIDGE SPORTING GOODS RETURN', -2599]];
  const buy = [['01/09', 'TRAILHEAD COFFEE ROASTERS BOISE ID', 675], ['01/12', 'PINE & PAPER STATIONERY 208-5550100 ID', 2340],
    ['01/17', 'BLUEBIRD AIRLINES 0012345678901 DALLAS TX', 28760], ['01/25', 'OAKRIDGE SPORTING GOODS BOISE ID', 8999],
    ['02/01', 'STREAMLINE VIDEO 866-5550144 CA', 1549], ['02/04', 'RIVERBEND FUEL 0447 MERIDIAN ID', 4412]];
  const int = [['02/07', 'PURCHASE INTEREST CHARGE', 418]];
  const prev = 43210; const sum = (a) => a.reduce((s, r) => s + r[2], 0);
  const next = prev + sum(pay) + sum(buy) + sum(int);
  d.newPage();
  d.left('Summit Ridge Rewards Card', 54, 748, 13, d.bold);
  d.left('Account Number: XXXX XXXX XXXX 5521', 54, 730); d.left('Opening/Closing Date 01/08/26 - 02/07/26', 360, 730);
  d.left('Credit Limit $8,000.00', 360, 716); d.left('Minimum Payment Due $35.00', 360, 702);
  d.left('ACCOUNT SUMMARY', 54, 690, 10, d.bold);
  [['Previous Balance', '$' + us(prev)], ['Payment, Credits', '-$' + us(sum(pay))], ['Purchases', '+$' + us(sum(buy))],
    ['Fees Charged', '$0.00'], ['Interest Charged', '+$' + us(sum(int))], ['New Balance', '$' + us(next)]]
    .forEach(([l, v], i) => { d.left(l, 54, 674 - i * 13); d.right(v, 280, 674 - i * 13); });
  let y = 570;
  d.left('ACCOUNT ACTIVITY', 54, y, 10, d.bold); y -= 18;
  d.left('Date of', 54, y + 9, 8, d.bold); d.left('Transaction', 54, y, 8, d.bold);
  d.left('Merchant Name or Transaction Description', 130, y, 8, d.bold); d.right('$ Amount', 560, y, 8, d.bold); y -= 18;
  const sect = (title, rows) => {
    d.left(title, 54, y, 9, d.bold); y -= 14;
    for (const [dt, desc, amt] of rows) { d.left(dt, 54, y); d.left(desc, 130, y); d.right((amt < 0 ? '-' : '') + us(amt), 560, y); y -= 13; }
    y -= 8;
  };
  sect('PAYMENTS AND OTHER CREDITS', pay); sect('PURCHASE', buy); sect('INTEREST CHARGED', int);
  d.left('TOTAL INTEREST FOR THIS PERIOD', 130, y + 8, 9, d.bold); d.right('$' + us(sum(int)), 560, y + 8, 9, d.bold);
  await save(d,'G-card-no-totals',{accountKind:'card',openingBalance:prev,closingBalance:next,checkStatus:'totals-verified',rows:[...pay,...buy,...int].map(([raw,description,amount])=>({
    date:`2026-${raw.replace('/','-')}`,dateRaw:raw,description,debit:amount>0 ? amount : null,credit:amount<0 ? -amount : null,balance:null,page:1,check:'unchecked',
  }))});
  truth.push({ name: 'G-card-no-totals', rows: 9, credits: -sum(pay), debits: sum(buy) + sum(int), kind: 'card', firstDate: '2026-01-21 (payments listed first)', expectCheck: 'totals-verified' });
}

// ── H: card, CR suffix, two wrapped date headers, reference on second line, DD Mon, GBP ──
{
  const d = await doc(StandardFonts.TimesRoman, StandardFonts.TimesRomanBold);
  const tx = [
    ['04 Feb', '05 Feb', ['MOORLAND GARDEN CENTRE YORK', 'Ref: 99120045'], 4250, false],
    ['07 Feb', '09 Feb', ['PAYMENT RECEIVED - THANK YOU'], 30000, true],
    ['11 Feb', '12 Feb', ['TRANSPENNINE RAIL TICKETS', 'Ref: 99120871'], 6340, false],
    ['15 Feb', '16 Feb', ['THE COPPER KETTLE CAFE LEEDS', 'Ref: 99121390'], 1895, false],
    ['19 Feb', '20 Feb', ['REFUND MOORLAND GARDEN CENTRE', 'Ref: 99121877'], 1200, true],
    ['24 Feb', '25 Feb', ['HARBOUR LIGHTS HOTEL WHITBY', 'Ref: 99122412'], 18900, false],
    ['28 Feb', '02 Mar', ['FOREIGN TRANSACTION FEE'], 285, false],
  ];
  const prev = 51240;
  const debits = tx.filter(t => !t[4]).reduce((s, t) => s + t[3], 0); const credits = tx.filter(t => t[4]).reduce((s, t) => s + t[3], 0);
  d.newPage();
  d.left('Pennine Gold Credit Card', 54, 748, 13, d.bold);
  d.left('Statement date 3 March 2026', 54, 730); d.left('Card number ending 7719', 380, 730);
  d.left('Previous balance', 54, 706); d.right('£' + us(prev), 250, 706);
  d.left('New balance', 54, 693); d.right('£' + us(prev + debits - credits), 250, 693);
  d.left('Credit limit', 300, 706); d.right('£5,000.00', 480, 706);
  d.left('Minimum payment', 300, 693); d.right('£25.00', 480, 693);
  let y = 650;
  d.left('Transaction', 54, y + 10, 8.5, d.bold); d.left('Date', 54, y, 8.5, d.bold);
  d.left('Process', 120, y + 10, 8.5, d.bold); d.left('Date', 120, y, 8.5, d.bold);
  d.left('Transaction Details', 186, y, 8.5, d.bold); d.right('Amount £', 560, y, 8.5, d.bold); y -= 17;
  for (const [t, p, desc, amt, cr] of tx) {
    d.left(t, 54, y); d.left(p, 120, y); d.left(desc[0], 186, y); d.right(us(amt) + (cr ? ' CR' : ''), 560, y);
    for (const e of desc.slice(1)) { y -= 11; d.left(e, 186, y); }
    y -= 15;
  }
  const iso=raw=>`2026-${raw.includes('Mar') ? '03' : '02'}-${raw.slice(0,2)}`;
  await save(d,'H-card-cr-suffix',{accountKind:'card',openingBalance:prev,closingBalance:prev+debits-credits,checkStatus:'totals-verified',rows:tx.map(([t,p,desc,amount,cr])=>({
    date:iso(t),dateRaw:t,secondaryDate:iso(p),secondaryDateRaw:p,description:desc.join('\n'),debit:cr ? null : amount,credit:cr ? amount : null,balance:null,page:1,check:'unchecked',
  }))});
  truth.push({ name: 'H-card-cr-suffix', rows: 7, credits, debits, kind: 'card', firstDate: '2026-02-04', expectCheck: 'totals-verified' });
}

// ── I: deposit account, wrapped headers, posting + value date, DD/MM/YYYY, balance on every row ──
{
  const d = await doc();
  const tx = [
    ['02/03/2026', '02/03/2026', ['INWARD TRANSFER', 'KESTREL CONSULTING PTY'], 412000], ['03/03/2026', '02/03/2026', ['EFTPOS HARBOURSIDE MARKET'], -6480],
    ['06/03/2026', '06/03/2026', ['DIRECT DEBIT', 'COASTAL POWER 0033118'], -18722], ['10/03/2026', '09/03/2026', ['ATM WITHDRAWAL 44 QUAY ST'], -30000],
    ['13/03/2026', '13/03/2026', ['OSKO PAYMENT TO R EXAMPLE', 'SHARED RENT'], -95000], ['20/03/2026', '20/03/2026', ['INTEREST CREDIT'], 187],
    ['27/03/2026', '26/03/2026', ['EFTPOS LANTERN BOOKS'], -3995],
  ];
  const begin = 208834; let bal = begin;
  d.newPage();
  d.left('Southern Cross Mutual', 54, 748, 13, d.bold);
  d.left('Everyday Account Statement', 54, 730); d.left('Statement period 01/03/2026 - 31/03/2026', 360, 730);
  d.left('BSB 000-000  Account 1234 5678', 360, 716);
  let y = 680;
  d.left('Posting', 54, y + 10, 8, d.bold); d.left('Date', 54, y, 8, d.bold); d.left('Value', 118, y + 10, 8, d.bold); d.left('Date', 118, y, 8, d.bold);
  d.left('Description', 182, y, 8, d.bold); d.right('Debit', 410, y, 8, d.bold); d.right('Credit', 485, y, 8, d.bold); d.right('Balance', 560, y, 8, d.bold); y -= 16;
  d.left('Opening Balance', 182, y); d.right(us(begin), 560, y); y -= 15;
  for (const [p, v, desc, amt] of tx) {
    bal += amt;
    d.left(p, 54, y); d.left(v, 118, y); d.left(desc[0], 182, y);
    if (amt < 0) d.right(us(amt), 410, y); else d.right(us(amt), 485, y);
    d.right(us(bal), 560, y);
    for (const e of desc.slice(1)) { y -= 11; d.left(e, 182, y); }
    y -= 15;
  }
  d.left('Closing Balance', 182, y, 9, d.bold); d.right(us(bal), 560, y, 9, d.bold);
  let running=begin;
  const iso=raw=>raw.split('/').reverse().join('-');
  await save(d,'I-value-date',{accountKind:'deposit',openingBalance:begin,closingBalance:bal,checkStatus:'passed',rows:tx.map(([p,v,desc,amount])=>{
    running+=amount;
    // Deposit ledger rows use posting dates; value dates are secondary.
    return {date:iso(p),dateRaw:p,secondaryDate:iso(v),secondaryDateRaw:v,description:desc.join('\n'),debit:amount<0 ? -amount : null,credit:amount>0 ? amount : null,balance:running,page:1,check:'ok'};
  })});
  truth.push({ name: 'I-value-date', rows: 7, opening: begin, closing: bal, kind: 'deposit', firstDate: '2026-03-02 (DMY)', expectCheck: 'passed' });
}
console.log(JSON.stringify(truth, null, 1));
