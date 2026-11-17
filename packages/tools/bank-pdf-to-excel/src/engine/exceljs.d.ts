// The browser bundle also runs in Node. Keep Node stream/Buffer types out of the engine.
declare module 'exceljs/dist/exceljs.min.js' {
  interface Cell { value: unknown; numFmt: string }
  interface Row { font: Record<string, unknown>; fill: Record<string, unknown>; getCell(index: number): Cell }
  interface Sheet {
    columns: { header: string; key: string; width: number }[];
    views: {state: string; ySplit: number}[];
    autoFilter: string;
    addRow(values: unknown[]): Row;
    getRow(index: number): Row;
  }
  class Workbook {
    creator: string;
    addWorksheet(name: string): Sheet;
    xlsx: {writeBuffer(): Promise<Uint8Array>};
  }
  const ExcelJS: {Workbook: typeof Workbook};
  export default ExcelJS;
}
