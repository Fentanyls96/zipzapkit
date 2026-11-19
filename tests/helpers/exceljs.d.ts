import 'exceljs';
import type { Workbook, XlsxReadOptions } from 'exceljs';

declare module 'exceljs' {
  interface Xlsx {
    // The runtime passes binary input to JSZip, which accepts Uint8Array.
    load(data: Uint8Array, options?: Partial<XlsxReadOptions>): Promise<Workbook>;
  }
}
