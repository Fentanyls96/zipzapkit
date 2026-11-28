// Guides: one page per question people ask, each with the tool that answers it embedded.
// The Planner writes this text; the pages are generated from it. Every statement here must be true of the
// product as built. No measured figure appears unless a script produced it.
export interface Guide {
  slug: string;
  /** Page title and H1, as the question or task in the reader's words. */
  title: string;
  /** Meta description. */
  description: string;
  /** The direct answer, first thing on the page. 40 to 60 words. */
  answer: string;
  /** The tool or preset page embedded on this guide. */
  tool: string;
  steps: string[];
  sections: { heading: string; body: string }[];
  /** Two sentences at most per answer. */
  faq: { q: string; a: string }[];
  related: string[];
}

export const guides: Guide[] = [
  {
    slug: 'bank-statement-pdf-to-excel',
    title: 'Bank statement PDF to Excel',
    description: 'Convert a bank statement PDF to Excel or CSV on your own device, then confirm the rows against the balances printed on the statement.',
    answer: 'Drop the statement PDF into the box below. The transactions are read on your device into a table with dates, descriptions, money out, money in and balance. Each row is checked against the running balance printed on the statement, so a misread amount is flagged before you export to Excel or CSV.',
    tool: 'bank-pdf-to-excel',
    steps: [
      'Drop a statement PDF that has selectable text.',
      'Look at the status line: it says whether the balances add up.',
      'Open any flagged row and correct it against your PDF.',
      'Download Excel or CSV.',
    ],
    sections: [
      { heading: 'How you know the result is right', body: 'A statement prints a balance after each transaction, or totals for the period. The tool recomputes those from the rows it read and compares them with what is printed. When they agree, a wrong amount or a missing row would have broken the chain. When they do not, the rows that fail are marked.' },
      { heading: 'What the check cannot tell you', body: 'Matching balances confirm the amounts and their direction. They do not confirm that a date or a description was read correctly, so glance over those columns before you rely on the file.' },
      { heading: 'When a statement will not convert', body: 'A scanned statement is a picture of a page with no text inside it, and scanned PDFs are not supported. If you cannot select the text in your PDF viewer, download the statement again from your bank as a PDF rather than printing and scanning it.' },
    ],
    faq: [
      { q: 'Is my statement uploaded anywhere?', a: 'No. The PDF is read in your browser and nothing is sent to a server.' },
      { q: 'Which number and date formats are read?', a: 'Dot or comma decimals, the usual thousands separators, signed amounts, and dates written with numbers or with English, Dutch or French month names.' },
      { q: 'What if my statement has several accounts?', a: 'The rows of each account table are read in order. Check the balance column to see where one account ends and the next begins.' },
    ],
    related: ['merge-pdf', 'csv-to-xlsx'],
  },
  {
    slug: 'merge-pdf-without-uploading',
    title: 'Merge PDF files without uploading them',
    description: 'Combine PDFs and pictures into one PDF in your browser. The files stay on your device; you can check that by turning your connection off.',
    answer: 'Drop your PDFs into the box below, put them in the order you want, and download one combined PDF. The work is done by your browser on your own device, so the files are never sent to a server. JPG and PNG pictures can go in the same pile and become pages.',
    tool: 'merge-pdf',
    steps: [
      'Drop the PDFs, and any JPG or PNG pictures, into the box.',
      'Use Move before and Move after to set the order.',
      'Run the merge, then download the combined PDF.',
    ],
    sections: [
      { heading: 'Why uploading matters', body: 'Most online PDF tools send your file to their server, process it there, and send the result back. For a contract, a payslip or an identity document, that means a copy has left your hands. Here the page loads once and the merging happens inside your browser.' },
      { heading: 'How to check it yourself', body: 'Load this page, then turn off your Wi-Fi or unplug the network cable. Drop your files and merge them. It still works, because nothing needs to be sent anywhere.' },
    ],
    faq: [
      { q: 'How many files can I merge at once?', a: 'The box says how many it takes at a time. Very large files are limited by the memory of your device, not by an account or a daily quota.' },
      { q: 'Can I merge a password-protected PDF?', a: 'Unlock it first with Unlock PDF, using the password you already have. Then merge the unlocked file.' },
      { q: 'Does merging reduce quality?', a: 'No. Pages are copied as they are; text stays text and pictures keep their resolution.' },
    ],
    related: ['split-pdf', 'compress-pdf', 'unlock-pdf'],
  },
  {
    slug: 'merge-csv-files-different-columns',
    title: 'Merge CSV files by column heading',
    description: 'Combine several CSV tables into one, matching columns by their headings so that reordered or missing columns line up correctly.',
    answer: 'Drop the files into the box below and choose to combine them. Columns are matched by heading, not by position, so a file with the same columns in another order lines up correctly. A column that one file lacks is left blank for its rows, and the result is one table.',
    tool: 'merge-csv',
    steps: [
      'Drop two or more CSV files.',
      'Check the preview: each heading appears once.',
      'Combine, then download the single table.',
    ],
    sections: [
      { heading: 'Why pasting files together goes wrong', body: 'Copying one file under another assumes both have the same columns in the same order. When an export changes, amounts slide under the wrong heading and nothing warns you. Matching by heading avoids that.' },
      { heading: 'What happens to columns that differ', body: 'A heading found in only some files becomes a column in the result, blank where a file did not have it. If one file repeats the same heading twice, the tool stops and tells you, because it cannot know which of the two you mean.' },
    ],
    faq: [
      { q: 'Do the files need the same delimiter?', a: 'No. Commas, semicolons and tabs are detected for each file.' },
      { q: 'Are numbers or dates changed?', a: 'No. Values are kept as written; a cell that looks like a formula is marked so a spreadsheet will not run it.' },
      { q: 'Are my files uploaded?', a: 'No. They are read and combined in your browser.' },
    ],
    related: ['remove-duplicate-rows', 'compare-csv', 'csv-to-xlsx'],
  },
  {
    slug: 'check-files-are-not-uploaded',
    title: 'Check your files are not uploaded',
    description: 'See for yourself that a file you process here stays on your device: watch the Network tab in your browser, then try it with the connection off.',
    answer: 'Open your browser’s developer tools on the Network tab, then process a file in the box below. You will see the page fetch its own code and send short usage counts, but no request carries your file. For a second check, turn your connection off and process another file: it still works.',
    tool: 'compress-jpg',
    steps: [
      'Open this page on a computer in Chrome, Edge, Firefox or Safari. In Safari, turn on the Develop menu in its settings first.',
      'Open the developer tools (F12, or Option-Command-I on a Mac) and choose the Network tab.',
      'Drop a picture into the box below and download the result.',
      'Select each request that appeared and look at what it sent. None of them carries your picture.',
      'Now turn off Wi-Fi or unplug the network cable, keep the page open, and process another picture.',
      'It still works, because nothing needs to be sent anywhere.',
    ],
    sections: [
      { heading: 'What the check shows', body: 'While the tool works, no request carries your file, its name or anything read from it. When the tool still works with the connection off, the work was done by your browser, on your device.' },
      { heading: 'What it does not show', body: 'The page itself, its scripts and its fonts are downloaded when it first loads, and a tool’s own code may be downloaded the first time you use it. These are downloads to your device. The check covers the browser and the files you try; browser extensions can make requests of their own.' },
      { heading: 'The usage counts you will see', body: 'When a tool takes in files, finishes or hands you a download, the browser sends one short message that counts it. It holds the event, the tool and the action, never file names, file contents or anything read from your files. Nothing is sent while you are offline, or when your browser sends Global Privacy Control or Do Not Track.' },
      { heading: 'One tool that downloads more', body: 'Bank statement to Excel may need to download additional parts of the tool after the page has loaded, as its page says under The details. For the offline check, use it once with the connection on first. Your statement is still read in your browser and is not uploaded.' },
    ],
    faq: [
      { q: 'Why do I see requests while a tool runs?', a: 'The first time you use a tool, the browser downloads that tool’s own code. Short usage counts are sent too, and they never include file names or contents.' },
      { q: 'Does this prove nothing is ever uploaded?', a: 'It shows what happened in your test, in your browser, with the page as it is today. Repeat it whenever you want to be sure.' },
      { q: 'Can I do the check on a phone?', a: 'The offline check works on a phone: process one file, turn on airplane mode, then process another. The Network tab needs a computer.' },
    ],
    related: ['merge-pdf', 'compress-pdf', 'image-convert'],
  },
];
