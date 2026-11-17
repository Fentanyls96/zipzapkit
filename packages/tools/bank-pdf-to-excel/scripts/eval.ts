import { readFile } from 'node:fs/promises';
import { evaluationFixtures } from './fixtures.js';
import { parseBytes } from './support.js';
const results=[];
let failed=false;
for(const {id,pdf,expected} of await evaluationFixtures()) {
  try {
    const table=await parseBytes(new Uint8Array(await readFile(pdf)));
    const fields=['date','dateRaw','secondaryDate','secondaryDateRaw','reference','description','debit','credit','balance','page','check'] as const;
    let correct=0;
    const total=expected.rows.length*fields.length;
    expected.rows.forEach((row,i)=>fields.forEach(field=>{if(row[field]===table.rows[i]?.[field])correct++;}));
    const metadata=(!expected.accountKind || table.accountKind===expected.accountKind) && table.checkSummary.status===expected.checkStatus && table.openingBalance===expected.openingBalance && table.closingBalance===expected.closingBalance && table.rowOrder===expected.rowOrder && table.decimalConvention===expected.decimalConvention;
    const passed=!expected.error && table.rows.length===expected.rows.length && correct===total && metadata;
    failed ||= !passed;
    results.push({fixture:id,expected:expected.rows.length,found:table.rows.length,'field accuracy':`${correct}/${total} (${total ? (100*correct/total).toFixed(2) : '0'}%)`,check:table.checkSummary.status,result:passed ? 'PASS' : 'FAIL'});
    if(!passed) for(let i=0;i<expected.rows.length;i++) {const differences=fields.filter(field=>expected.rows[i]![field]!==table.rows[i]?.[field]);if(differences.length)console.error(id,i,differences.map(field=>({field,expected:expected.rows[i]![field],found:table.rows[i]?.[field]})));}
  } catch(error) {
    const code=(error as {code?:string}).code ?? String(error);
    const passed=code===expected.error;failed ||= !passed;
    results.push({fixture:id,expected:expected.rows.length,found:0,'field accuracy':'n/a',check:code,result:passed ? 'PASS' : 'FAIL'});
  }
}
console.table(results);
console.log('Synthetic consistency only. This evaluation does not measure real-world statement accuracy.');
if(failed)process.exitCode=1;
