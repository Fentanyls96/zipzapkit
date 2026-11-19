import { engine } from '@repo/bank-pdf-to-excel/engine';
import { bootBrowserToolWorker } from '@repo/core/browser';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker';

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
bootBrowserToolWorker(engine, {port:self, ready:pdfReady});
