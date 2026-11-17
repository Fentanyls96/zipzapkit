import { readFile } from 'node:fs/promises';
import { parseBytes, context } from './support.js';
import { readTextPages } from '../src/engine/index.js';
import { parseStatement } from '../src/engine/statement/pipeline.js';
const args=process.argv.slice(2),file=args.find(arg=>arg!=='--debug'),debug=args.includes('--debug');
if(!file) {console.error('Usage: npm run parse -w @repo/bank-pdf-to-excel -- <file.pdf> [--debug]');process.exitCode=1;}
else try {
  const bytes=new Uint8Array(await readFile(file));
  const table=debug ? parseStatement(await readTextPages(bytes,context()),'auto',event=>console.log(JSON.stringify(event))) : await parseBytes(bytes);
  console.table(table.rows.map(({id,page,date,dateRaw,description,debit,credit,balance,check})=>({id,page,date,dateRaw,description,debit,credit,balance,check})));
  console.log(JSON.stringify({minorUnitDigits:table.minorUnitDigits,decimalConvention:table.decimalConvention,rowOrder:table.rowOrder,openingBalance:table.openingBalance,closingBalance:table.closingBalance,check:table.checkSummary},null,2));
} catch(error) {console.error((error as {code?:string}).code ?? String(error));process.exitCode=1;}
