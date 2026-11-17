import { engine, setExcelUrl } from '@repo/sheet-kit/engine';
import { bootBrowserToolWorker } from '@repo/core/browser';
import spreadsheetSourceUrl from 'exceljs/dist/exceljs.min.js?url';
// Warm the same pinned asset used by the bank tool before enabling intake.
// Every operation afterwards uses only local files and this cached module.
const ready=(async()=>{
  const response=await fetch(spreadsheetSourceUrl);if(!response.ok)throw new Error('spreadsheet-unavailable');
  const source=await response.text();
  const url=URL.createObjectURL(new Blob(['const module={exports:{}};const exports=module.exports;\n',source,'\nexport default module.exports;\n'],{type:'text/javascript'}));
  setExcelUrl(url);
})();
bootBrowserToolWorker(engine,{port:self,ready});
