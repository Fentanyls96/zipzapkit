import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = new URL('./',import.meta.url);
function random(seed) { let state=seed; return () => { state=(Math.imul(state,1664525)+1013904223)>>>0; return state/4294967296; }; }
const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function dateText(iso,style) {
  const [year,month,day]=iso.split('-');
  return style==='md' ? `${month}/${day}` : style==='uk' ? `${day} ${monthNames[+month-1]}` : style==='eu' ? `${day}.${month}.${year}` : iso;
}
function money(value,style='dot') {
  const whole=Math.floor(Math.abs(value)/100).toLocaleString('en-US');
  const cents=String(Math.abs(value)%100).padStart(2,'0');
  return style==='comma' ? whole.replace(/,/g,'.')+','+cents : whole+'.'+cents;
}
/** Source data is the oracle. This module never imports or calls the parser. */
function transactions(count,{seed=173,rollover=false,grouped=false,multiline=false}={}) {
  const rand=random(seed); let balance=182735;
  return Array.from({length:count},(_,i) => {
    const day=new Date(Date.UTC(2026,rollover ? 11 : 0,(rollover ? 26 : 2)+(grouped ? Math.floor(i/3) : i)));
    const amount= Math.floor(rand()*32000)+103;
    const credit=i%4===1;
    balance += credit ? amount : -amount;
    const description=['Cedar market','Salary deposit','Metro pass','Maple books'][i%4]+` ${i+1}`;
    return {date:day.toISOString().slice(0,10),description:description+(multiline ? '\nReference 12/08/2026 amount 1,234.56'+(i%2 ? '\nInvoice 2026-01-02 trace 98012345' : '') : ''),debit:credit ? null : amount,credit:credit ? amount : null,balance};
  });
}
export const fixtureSpecs = [
  {id:'separate',mode:'separate',dateStyle:'md',count:12,pages:2},
  {id:'signed',mode:'signed',count:12},
  {id:'uk-grouped',mode:'separate',dateStyle:'uk',grouped:true,count:12},
  {id:'decimal-comma',mode:'signed',dateStyle:'eu',decimal:'comma',trailing:true,count:12},
  {id:'markers',mode:'markers',count:12},
  {id:'multiline',mode:'separate',multiline:true,count:12},
  {id:'reverse',mode:'separate',reverse:true,count:12},
  {id:'card',mode:'card',count:12},
  {id:'rollover',mode:'separate',dateStyle:'md',rollover:true,count:18,pages:3},
  {id:'split-jitter',mode:'separate',dateStyle:'md',split:true,count:12},
  {id:'no-header',mode:'signed',noHeader:true,count:12},
  {id:'unsigned',mode:'unsigned',count:12},
  {id:'mismatch',mode:'separate',mismatch:true,count:12},
  {id:'image-only',imageOnly:true,count:0},
  {id:'no-table',noTable:true,count:0},
];
export async function createFixture(spec) {
  const pdf=await PDFDocument.create();
  pdf.setTitle('Fictional statement'); pdf.setAuthor('Synthetic fixtures');
  pdf.setCreationDate(new Date('2026-01-01T00:00:00Z'));pdf.setModificationDate(new Date('2026-01-01T00:00:00Z'));
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  const rand=random(651);
  const source=transactions(spec.count,spec);
  const opening=182735, closing=source.at(-1)?.balance ?? opening;
  if(spec.mismatch) source[3].balance+=1;
  const display=spec.reverse ? [...source].reverse() : source;
  const pageCount=spec.pages ?? 1;
  const perPage=Math.ceil(display.length/pageCount);
  const expected=[];
  for(let p=0;p<pageCount;p++) {
    const page=pdf.addPage([612,792]);
    const draw=(text,x,y,size=9,right=false) => {
      if(!text) return;
      const width=font.widthOfTextAtSize(text,size);
      const left=right ? x-width : x;
      if(spec.split) {
        let offset=0;
        // Draw chunks individually with no manufactured spaces; PDF.js sees jittered items.
        for(let k=0;k<text.length;k+=3) {
          const piece=text.slice(k,k+3);
          page.drawText(piece,{x:left+offset+(rand()-.5)*.3,y:y+(rand()-.5)*.7,size,font});
          offset+=font.widthOfTextAtSize(piece,size);
        }
      } else page.drawText(text,{x:left,y,size,font});
    };
    if(spec.imageOnly) {
      const image=await pdf.embedPng(Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL1sAAAAASUVORK5CYII=','base64')));
      page.drawImage(image,{x:20,y:20,width:500,height:700});continue;
    }
    if(spec.noTable) {draw('A fictional letter with selectable text and no transactions.',40,700,12);continue;}
    draw('Willow Vale Bank',40,754,18);draw('Alex Sample / Account 000000 / FICTIONAL SAMPLE',40,730);
    draw(spec.rollover ? 'Statement period: December 26 2026 to January 31 2027' : 'Statement period: January 2026',40,710);
    const separate=spec.mode==='separate';
    const balance=spec.mode!=='card';
    const xs=separate ? [40,128,390,478,578] : balance ? [40,128,460,578] : [40,128,578];
    const titles=separate ? ['Date','Description',...(spec.grouped ? ['Paid out','Paid in'] : ['Withdrawals','Deposits']),'Balance'] : ['Date','Description','Amount',...(balance ? ['Balance'] : [])];
    if(!spec.noHeader) titles.forEach((value,i)=>draw(value,xs[i],670,9,i>=2));
    let y=644;
    const batch=display.slice(p*perPage,(p+1)*perPage);
    const fmt=value=>money(value,spec.decimal);
    if(p===0) {draw('Opening balance',128,y); if(balance)draw(fmt(opening),578,y,9,true); y-=22;}
    else {const value=spec.reverse ? batch[0].balance : display[p*perPage-1].balance;draw('Balance brought forward',128,y); if(balance)draw((value<0 ? '-' : '')+fmt(value),578,y,9,true);y-=22;draw('continued',40,y);y-=16;}
    let previousDate='';
    batch.forEach((row,index) => {
      const dateRaw=dateText(row.date,spec.dateStyle);
      const showDate=!spec.grouped || row.date!==previousDate;
      draw(showDate ? dateRaw : '',40,y);
      const descriptions=row.description.split('\n');
      draw(descriptions[0],128,y);
      const value=row.credit ?? -row.debit;
      const showBalance=!spec.grouped || batch[index+1]?.date!==row.date;
      const rowBalance=balance && showBalance ? row.balance : null;
      if(separate) {if(row.debit!==null)draw(fmt(row.debit),390,y,9,true);if(row.credit!==null)draw(fmt(row.credit),478,y,9,true);}
      else {
        let amount=fmt(value);
        if(spec.mode==='signed' && value<0)amount=spec.trailing ? amount+'-' : '-'+amount;
        if(spec.mode==='markers')amount+=' '+(value<0 ? 'DR' : 'CR');
        if(spec.mode==='card' && value>0)amount='('+amount+')';
        draw(amount,balance ? 460 : 578,y,9,true);
      }
      if(rowBalance!==null)draw((rowBalance<0 ? '-' : '')+fmt(rowBalance),578,y,9,true);
      for(let d=1;d<descriptions.length;d++)draw(descriptions[d],128,y-d*13);
      const check=spec.mode==='card' ? 'unchecked' : spec.mode==='unsigned' ? 'inferred' : spec.mismatch && (index===3 || index===4) ? 'mismatch' : 'ok';
      expected.push({...row,page:p+1,dateRaw:showDate ? dateRaw : '',balance:rowBalance,check});
      previousDate=row.date;y-=spec.dense ? 12 : 24+(descriptions.length-1)*13;
    });
    if(balance) {const value=p===pageCount-1 ? closing : batch.at(-1).balance;draw(p===pageCount-1 ? 'Closing balance' : 'Balance carried forward',128,y-2);draw((value<0 ? '-' : '')+fmt(value),578,y-2,9,true);}
    draw(`Page ${p+1} of ${pageCount}`,40,28);
  }
  return {bytes:await pdf.save({useObjectStreams:false}),expected:{id:spec.id,rows:expected,openingBalance:spec.mode==='card' ? null : opening,closingBalance:spec.mode==='card' ? null : closing,rowOrder:spec.reverse ? 'reverse' : 'chronological',decimalConvention:spec.decimal==='comma' ? 'comma' : 'dot',checkStatus:spec.mode==='card' ? 'unavailable' : spec.mismatch ? 'failed' : 'passed',error:spec.imageOnly ? 'no-text-layer' : spec.noTable ? 'no-table-found' : null}};
}
export async function generate() {
  await mkdir(new URL('generated/',root),{recursive:true});
  for(const spec of fixtureSpecs) {
    const fixture=await createFixture(spec);
    await writeFile(new URL(`generated/${spec.id}.pdf`,root),fixture.bytes);
    await writeFile(new URL(`generated/${spec.id}.json`,root),JSON.stringify(fixture.expected,null,2)+'\n');
    if(spec.id==='separate') {
      await writeFile(new URL('statement.pdf',root),fixture.bytes);
      // The public sample must use the same deterministic input as the engine tests.
      await writeFile(new URL('../../../../apps/web/public/samples/statement.pdf',root),fixture.bytes);
      await writeFile(new URL('metadata.json',root),JSON.stringify({bytes:fixture.bytes.length,pages:2},null,2)+'\n');
    }
  }
  console.log(`Generated ${fixtureSpecs.length} deterministic fictional fixtures`);
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)await generate();
