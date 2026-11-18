// Invented statement (fixtures/generated/signed.pdf) saved with an open password, as many banks send e-statements.
// Run from the repo root: node packages/tools/bank-pdf-to-excel/fixtures/layouts/locked/generate.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
const here = new URL('.', import.meta.url), source = new URL('../../generated/signed.pdf', here);
export const password = 'Fixture-2026';
const permissions = { printing: 'highResolution', modifying: false, copying: false, annotating: false, fillingForms: false, contentAccessibility: true, documentAssembly: false };
for (const [name, algorithm, userPassword] of [['aes256.pdf', 'AES-256', password], ['aes128.pdf', 'AES-128', password], ['owner-only.pdf', 'AES-256', '']]) {
  const doc = await PDFDocument.load(await readFile(source));
  doc.setCreationDate(new Date(Date.UTC(2026, 0, 1))); doc.setModificationDate(new Date(Date.UTC(2026, 0, 1)));
  try { doc.encrypt({ userPassword, ownerPassword: 'owner-' + password, algorithm, permissions }); await writeFile(new URL(name, here), await doc.save()); console.log('wrote', name); }
  catch (error) { console.log('skipped', name, String(error).slice(0, 120)); }
}
