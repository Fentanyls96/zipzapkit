// Reviewer's independent statements: layouts the implementer never saw.
// Usage: node gen.mjs <repoRoot> <outDir>
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [repo, out] = process.argv.slice(2);
const truthOnly = process.argv.includes('--truth-only');
const require = createRequire(resolve(repo, 'package.json'));
const { PDFDocument, StandardFonts } = require('@cantoo/pdf-lib');
mkdirSync(out, { recursive: true });
// Existing review PDFs are immutable inputs. Truth comes only from the source
// transactions below, never from extraction or the parser.
async function save(d, name, expected) {
  const path = join(out, `${name}.pdf`);
  if (!truthOnly && !existsSync(path)) writeFileSync(path, await d.pdf.save());
  writeFileSync(join(out, `${name}.json`), JSON.stringify({id:name,decimalConvention:'dot',rowOrder:'chronological',error:null,...expected},null,2)+'\n');
}

const fmt = (cents, { sign = false, dollar = false } = {}) => {
  const neg = cents < 0;
  const s = (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (sign && neg ? '-' : '') + (dollar ? '$' : '') + s;
};

async function doc() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page;
  const api = {
    pdf,
    newPage() { page = pdf.addPage([612, 792]); return page; },
    left(t, x, y, size = 9, f = font) { page.drawText(t, { x, y, size, font: f }); },
    right(t, xr, y, size = 9, f = font) { page.drawText(t, { x: xr - f.widthOfTextAtSize(t, size), y, size, font: f }); },
    bold,
  };
  return api;
}

// ── A: US checking, signed amount + balance, summary table as a trap ──
async function layoutA() {
  const d = await doc();
  const tx = [
    ['01/02', ['Card Purchase 12/31 Corner Market 4471', 'Springfield IL Card 8842'], -4518],
    ['01/03', ['ACH Deposit Northwind Payroll PPD ID: 9111000022'], 215000],
    ['01/05', ['Online Transfer To Sav ...3310 Transaction#: 20260105881'], -50000],
    ['01/05', ['ATM Withdrawal 01/05 200 Main St Springfield IL'], -10000],
    ['01/09', ['Card Purchase 01/08 Fuel Stop 0092 Springfield IL', 'Card 8842'], -3861],
    ['01/12', ['Check # 1042'], -120000],
    ['01/15', ['Zelle Payment From Jordan Example 19384455021'], 17640],
    ['01/17', ['ACH Deposit Northwind Payroll PPD ID: 9111000022'], 215000],
    ['01/20', ['City Utilities Web Pmts 5520001 Web ID: 1234567890'], -14233],
    ['01/22', ['Card Purchase W/Cash 01/21 Grocer 113 Springfield IL', 'Purchase $62.10 Cash Back $40.00 Card 8842'], -10210],
    ['01/26', ['Monthly Service Fee'], -1200],
    ['01/29', ['Interest Payment'], 12],
  ];
  const begin = 425018;
  let bal = begin;
  const rows = tx.map(([date, desc, amt]) => { bal += amt; return { date, desc, amt, bal }; });
  const deposits = tx.filter(t => t[2] > 0).reduce((s, t) => s + t[2], 0);
  const withdrawals = tx.filter(t => t[2] < 0).reduce((s, t) => s + t[2], 0);

  const header = (y) => {
    d.left('DATE', 60, y, 8, d.bold); d.left('DESCRIPTION', 110, y, 8, d.bold);
    d.right('AMOUNT', 470, y, 8, d.bold); d.right('BALANCE', 560, y, 8, d.bold);
  };
  d.newPage();
  d.left('Harbor & Pine Bank, N.A.', 60, 750, 12, d.bold);
  d.left('P O Box 100200, Columbus, OH 43218', 60, 736);
  d.left('January 01, 2026 through January 30, 2026', 380, 750);
  d.left('Account Number: 000000731204455', 380, 736);
  d.left('ALEX SAMPLE', 60, 700); d.left('1200 ELM STREET APT 4', 60, 688); d.left('SPRINGFIELD IL 62701', 60, 676);
  d.left('CHECKING SUMMARY', 60, 640, 10, d.bold);
  d.right('AMOUNT', 400, 640, 8, d.bold);
  const summary = [['Beginning Balance', fmt(begin, { dollar: true })], ['Deposits and Additions', fmt(deposits)],
    ['ATM & Debit Card Withdrawals', fmt(-28589, { sign: true })], ['Electronic Withdrawals', fmt(withdrawals + 28589, { sign: true })],
    ['Ending Balance', fmt(bal, { dollar: true })]];
  summary.forEach(([l, v], i) => { d.left(l, 60, 624 - i * 13); d.right(v, 400, 624 - i * 13); });
  d.left('TRANSACTION DETAIL', 60, 540, 10, d.bold);
  header(524);
  let y = 510;
  d.left('Beginning Balance', 110, y); d.right(fmt(begin, { dollar: true }), 560, y); y -= 14;
  rows.forEach((r, i) => {
    if (i === 7) {
      d.left('Page 1 of 2', 280, 40, 8);
      d.newPage(); d.left('Harbor & Pine Bank, N.A.', 60, 750, 12, d.bold);
      d.left('January 01, 2026 through January 30, 2026', 380, 750);
      d.left('TRANSACTION DETAIL (continued)', 60, 720, 10, d.bold); header(704); y = 690;
    }
    d.left(r.date, 60, y); d.left(r.desc[0], 110, y);
    d.right(fmt(r.amt, { sign: true }), 470, y); d.right(fmt(r.bal), 560, y);
    for (const extra of r.desc.slice(1)) { y -= 11; d.left(extra, 110, y); }
    y -= 14;
  });
  d.left('Ending Balance', 110, y, 9, d.bold); d.right(fmt(bal, { dollar: true }), 560, y, 9, d.bold);
  d.left('Page 2 of 2', 280, 40, 8);
  await save(d, 'A-us-signed', {openingBalance:begin,closingBalance:bal,checkStatus:'passed',rows:rows.map((r,i)=>({
    date:`2026-${r.date.replace('/','-')}`,dateRaw:r.date,description:r.desc.join('\n'),debit:r.amt<0 ? -r.amt : null,credit:r.amt>0 ? r.amt : null,balance:r.bal,page:i<7 ? 1 : 2,check:'ok'
  }))});
  return { name: 'A-us-signed', rows: rows.length, opening: begin, closing: bal, credits: deposits, debits: -withdrawals };
}

// ── B: two sections, no running balance, MM/DD/YY, section totals ──
async function layoutB() {
  const d = await doc();
  const dep = [['02/03/26', 'Payroll Northwind Trading DES:DIRECT DEP ID:771', 184500], ['02/14/26', 'Mobile Deposit Ref 00412', 32000],
    ['02/17/26', 'Payroll Northwind Trading DES:DIRECT DEP ID:771', 184500], ['02/25/26', 'Refund Cedar Outfitters 02/24', 4599]];
  const wd = [['02/02/26', 'CHECKCARD 0201 Lakeside Cafe Madison WI 2443', -1875], ['02/04/26', 'Rent Maple Court Apts DES:WEB PMT ID:55120', -135000],
    ['02/09/26', 'CHECKCARD 0208 Transit Authority 5521', -6000], ['02/11/26', 'Electric Coop DES:BILLPAY ID:8834410', -9342],
    ['02/19/26', 'ATM 02/19 #000881 WITHDRWL 14 State St Madison WI', -8000], ['02/23/26', 'CHECKCARD 0222 Bookshop On Third 9917', -3210]];
  d.newPage();
  d.left('Meridian Lakes Bank', 60, 750, 12, d.bold);
  d.left('Your checking account', 60, 730, 10);
  d.left('for February 1, 2026 to February 28, 2026', 60, 716); d.left('Account number: 4410 0032 7781', 380, 716);
  d.left('Beginning balance on February 1, 2026', 60, 690); d.right('$2,104.33', 560, 690);
  const section = (title, items, y, totalLabel) => {
    d.left(title, 60, y, 10, d.bold); y -= 16;
    d.left('Date', 60, y, 8, d.bold); d.left('Description', 120, y, 8, d.bold); d.right('Amount', 560, y, 8, d.bold); y -= 13;
    for (const [date, desc, amt] of items) { d.left(date, 60, y); d.left(desc, 120, y); d.right(fmt(amt, { sign: true }), 560, y); y -= 13; }
    const total = items.reduce((s, i) => s + i[2], 0);
    d.left(totalLabel, 60, y, 9, d.bold); d.right(fmt(total, { sign: true, dollar: true }).replace('-$', '-$'), 560, y, 9, d.bold);
    return y - 30;
  };
  let y = section('Deposits and other additions', dep, 650, 'Total deposits and other additions');
  section('Withdrawals and other subtractions', wd, y, 'Total withdrawals and other subtractions');
  d.left('Page 1 of 1', 280, 40, 8);
  await save(d, 'B-sections', {openingBalance:210433,closingBalance:null,checkStatus:'totals-verified',rows:[...dep,...wd].map(([date,description,amt])=>({
    date:`20${date.slice(6)}-${date.slice(0,2)}-${date.slice(3,5)}`,dateRaw:date,description,debit:amt<0 ? -amt : null,credit:amt>0 ? amt : null,balance:null,page:1,check:'unchecked'
  }))});
  return { name: 'B-sections', rows: dep.length + wd.length, credits: dep.reduce((s, i) => s + i[2], 0), debits: -wd.reduce((s, i) => s + i[2], 0) };
}

// ── C: UK style with a payment-type code column, DD Mon YY, balance at day end ──
async function layoutC() {
  const d = await doc();
  const tx = [
    ['04 Mar 26', 'VIS', ['RIVERSIDE GROCERS', 'LEEDS'], -3412], ['04 Mar 26', 'DD', ['NORTHERN WATER 40021988'], -4150],
    ['06 Mar 26', 'CR', ['ASHDOWN LOGISTICS LTD', 'SALARY'], 231075], ['09 Mar 26', 'BP', ['J EXAMPLE', 'RENT MARCH'], -85000],
    ['09 Mar 26', 'VIS', ['RAIL TICKETS ONLINE', '0345 000 0000'], -2790], ['09 Mar 26', 'ATM', ['CASH HIGH ST 09MAR'], -5000],
    ['13 Mar 26', 'SO', ['SAVINGS 40-11-62 12345678'], -20000], ['17 Mar 26', 'VIS', ['PAGE AND SPINE BOOKS'], -1899],
    ['20 Mar 26', 'CR', ['HMRC REFUND 2025'], 12040], ['24 Mar 26', 'DD', ['BROADBAND CO 7781'], -3200],
  ];
  const begin = 104257; let bal = begin;
  const rows = tx.map(([date, type, desc, amt]) => { bal += amt; return { date, type, desc, amt, bal }; });
  d.newPage();
  d.left('Calder Valley Bank plc', 50, 750, 12, d.bold);
  d.left('Your Current Account statement', 50, 730, 10);
  d.left('3 March to 31 March 2026', 50, 716); d.left('Sort code 40-22-18   Account number 61230045', 330, 716);
  d.left('Account Name', 50, 700); d.left('Mr A Sample', 130, 700);
  let y = 670;
  d.left('Date', 50, y, 8, d.bold); d.left('Payment type and details', 110, y, 8, d.bold);
  d.right('Paid out', 400, y, 8, d.bold); d.right('Paid in', 480, y, 8, d.bold); d.right('Balance', 560, y, 8, d.bold); y -= 14;
  d.left('03 Mar 26', 50, y); d.left('BALANCE BROUGHT FORWARD', 140, y); d.right(fmt(begin), 560, y); y -= 14;
  rows.forEach((r, i) => {
    const firstOfDay = i === 0 || rows[i - 1].date !== r.date;
    const lastOfDay = i === rows.length - 1 || rows[i + 1].date !== r.date;
    if (firstOfDay) d.left(r.date, 50, y);
    d.left(r.type, 110, y); d.left(r.desc[0], 140, y);
    for (const extra of r.desc.slice(1)) { y -= 11; d.left(extra, 140, y); }
    // amounts sit on the LAST line of the entry, as on real UK statements
    if (r.amt < 0) d.right(fmt(-r.amt), 400, y); else d.right(fmt(r.amt), 480, y);
    if (lastOfDay) d.right(fmt(r.bal), 560, y);
    y -= 14;
  });
  d.left('31 Mar 26', 50, y); d.left('BALANCE CARRIED FORWARD', 140, y); d.right(fmt(bal), 560, y);
  await save(d, 'C-uk-typed', {openingBalance:begin,closingBalance:bal,checkStatus:'passed',rows:rows.map((r,i)=>({
    date:`2026-03-${r.date.slice(0,2)}`,dateRaw:i===0 || rows[i-1].date!==r.date ? r.date : '',description:r.type+' '+r.desc.join('\n'),debit:r.amt<0 ? -r.amt : null,credit:r.amt>0 ? r.amt : null,
    balance:i===rows.length-1 || rows[i+1].date!==r.date ? r.bal : null,page:1,check:'ok'
  }))});
  return { name: 'C-uk-typed', rows: rows.length, opening: begin, closing: bal,
    credits: tx.filter(t => t[3] > 0).reduce((s, t) => s + t[3], 0), debits: -tx.filter(t => t[3] < 0).reduce((s, t) => s + t[3], 0) };
}

console.log(JSON.stringify([await layoutA(), await layoutB(), await layoutC()], null, 1));
