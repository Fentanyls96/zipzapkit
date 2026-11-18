// Handwritten statement for the two-account review/export journey. No engine code.
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { writeFile } from 'node:fs/promises';
const pdf=await PDFDocument.create();
const font=await pdf.embedFont(StandardFonts.Helvetica);
const page=pdf.addPage([612,792]);
function line(y,cells) {
  for(const [text,x] of cells)page.drawText(text,{x,y,size:10,font});
}
line(750,[['Statement: January 2025',40]]);
line(710,[['USD Checking Account 004271',40]]);
line(690,[['Date',40],['Description',140],['Debit',350],['Credit',430],['Balance',510]]);
line(670,[['2025-01-02',40],['Cedar market',140],['12.00',350],['988.00',510]]);
line(650,[['2025-01-03',40],['Refund',140],['5.00',430],['993.00',510]]);
line(590,[['EUR Savings Account 009183',40]]);
line(570,[['Date',40],['Description',140],['Debit',350],['Credit',430],['Balance',510]]);
line(550,[['2025-01-04',40],['Interest',140],['2.00',430],['502.00',510]]);
line(530,[['2025-01-05',40],['Transfer',140],['10.00',350],['492.00',510]]);
await writeFile(new URL('statement.pdf',import.meta.url),await pdf.save());
