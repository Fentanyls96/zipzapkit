import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { toolCatalog } from '../apps/web/src/catalog.js';
import { detectFileType, isIndependentAction } from '@repo/core';
export function coverageReport() {
  const tools=toolCatalog.map(entry=>entry.manifest),extensions=[...new Set(tools.flatMap(tool=>tool.accepts.extensions))].sort();
  const rows=extensions.map(extension=>{
    const type=detectFileType(new Uint8Array(),'file'+extension);
    const actions=tools.flatMap(tool=>tool.actions.filter(action=>action.accepts.includes(type)||action.accepts.includes('*')).map(action=>({toolId:tool.id,action}))).sort((a,b)=>a.action.rank-b.action.rank||a.toolId.localeCompare(b.toolId)||a.action.id.localeCompare(b.action.id)).map(match=>{
      const tool=tools.find(tool=>tool.id===match.toolId)!;
      return `${tool.content.en.ui[`action.${match.action.id}`]} (${tool.id}${isIndependentAction(tool.id,match.action.id)?`; 1–${match.action.maxFiles} files, separate results + ZIP`:match.action.maxFiles>1?`; ${match.action.minFiles}–${match.action.maxFiles} files`:''})`;
    });
    return `| ${extension} | ${actions.join('; ')}${extension==='.doc'?' — Legacy Word reading is unavailable; save as .docx first.':''} |`;
  });
  const wildcard=tools.flatMap(tool=>tool.actions.filter(action=>action.accepts.includes('*')).map(action=>`${tool.content.en.ui[`action.${action.id}`]} (${tool.id}; ${action.minFiles}–${action.maxFiles} files)`));
  return ['# File coverage','','Generated from the registry by `npm run report:coverage`. Actions include single files and batches; the picker groups detected types, skips formats no tool can open, and checks each active selection against action file limits and per-file byte limits. Platform image decoding may vary.','','| Extension | Actions offered |','| --- | --- |',...rows,`| Any other extension | ${wildcard.join('; ')} |`,'','The Zip files page accepts file contents of any type for packaging. File checksum reads any file as opaque data; its presence makes unknown formats available in their own selection group. Packaging and checksum support do not imply a format reader. This does not imply support for opening, converting or extracting that format. Images to PDF is supplied by pdf-kit. Legacy .doc files can be packed, but cannot be read as Word documents.','','## Not yet, and why','','- Word/Excel/PowerPoint to PDF with layout: the browser libraries we ship cannot preserve Office page layout.','- Scanned PDFs (OCR): no OCR engine or recognition model ships.','- DWG: no compatible browser reader with an approved licence is included.','- DXF: no drawing reader or renderer ships.','- STEP: no CAD geometry reader or renderer ships.','- HEIC: no portable decoder with an approved licence ships.','- Frame-exact video trim and video re-encoding are unavailable. Fast trim copies video from a keyframe. AVI, WMV and FLV readers are unavailable.',''].join('\n');
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){await writeFile('docs/coverage.md',coverageReport());console.log('Generated docs/coverage.md from the registry');}
