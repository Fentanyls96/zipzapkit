import { engine } from '@repo/bank-pdf-to-excel/engine';
import { bootBrowserToolWorker } from '@repo/core/browser';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker';
import spreadsheetSourceUrl from 'exceljs/dist/exceljs.min.js?url';
import { setSpreadsheetModuleUrl } from '@repo/bank-pdf-to-excel/export-setup';
import { prepareSpreadsheetAfterParse } from './spreadsheet';

// PDF.js owns its worker protocol, so give it a separate, eagerly warmed port.
// Both PDF workers finish loading before the shell enables intake.
const pdfWorker = new PdfWorker();
GlobalWorkerOptions.workerPort = pdfWorker;
const pdfReady = new Promise<void>((resolve, reject) => {
  pdfWorker.addEventListener('message', function ready(event: MessageEvent) {
    if (event.data?.action !== 'ready') return;
    pdfWorker.removeEventListener('message', ready);
    resolve();
  });
  pdfWorker.addEventListener('error', () => reject(new Error('PDF worker failed')), { once: true });
});
// Cache bytes after a successful parse, before returning the ready preview.
// Evaluate ExcelJS only on export; its Blob module then needs no network.
const preparedEngine = prepareSpreadsheetAfterParse(engine, async () => {
  const response = await fetch(spreadsheetSourceUrl);
  if (!response.ok) throw new Error('Spreadsheet module unavailable');
  const source = await response.text();
  const url = URL.createObjectURL(new Blob([
    'const module={exports:{}};const exports=module.exports;\n', source, '\nexport default module.exports;\n',
  ],{type:'text/javascript'}));
  setSpreadsheetModuleUrl(url);
});
bootBrowserToolWorker(preparedEngine, {port:self, ready:pdfReady});
