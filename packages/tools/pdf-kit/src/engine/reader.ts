import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
/** Platform resource factories are warmed before intake; they never fetch during a job. */
let resources: Record<string, unknown> = {};
export function setPdfResources(value: Record<string, unknown>) { resources = value; }
export function openPdf(data: Uint8Array) {
  return getDocument({ data, verbosity: 0, useSystemFonts: false, disableFontFace: true, useWasm: false, useWorkerFetch: false, stopAtErrors: true, ...resources });
}
