import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, type PDFDocument, type PDFObject } from '@cantoo/pdf-lib';
import type { EngineContext } from '@repo/core/contract';
import { check, step } from './common.js';
const N=PDFName.of;
export interface Removed { infoFields:string[];xmp:number;javascript:number;attachments:number;thumbnails:number;comments:number }
/** Discard unreachable objects as well as their references: removed private data must not survive a full save. */
export function prune(doc:PDFDocument,ctx:EngineContext) {
  const refs=new Set<string>(),objects=new Set<PDFObject>(),pending=Object.values(doc.context.trailerInfo).filter((v):v is PDFObject=>!!v);
  let budget=0;
  while(pending.length){
    if(++budget>1_000_000)throw {code:'invalid-pdf'};if(budget%1000===0)check(ctx);
    let object=pending.pop()!;
    if(object instanceof PDFRef){if(refs.has(object.toString()))continue;refs.add(object.toString());const value=doc.context.lookup(object);if(!value)continue;object=value;}
    if(objects.has(object))continue;objects.add(object);
    const dict=object instanceof PDFRawStream?object.dict:object;
    if(dict instanceof PDFDict)pending.push(...dict.values());
    else if(dict instanceof PDFArray)pending.push(...dict.asArray());
  }
  for(const [ref] of doc.context.enumerateIndirectObjects())if(!refs.has(ref.toString()))doc.context.delete(ref);
}
export async function cleanDetails(doc:PDFDocument,removeComments:boolean,ctx:EngineContext):Promise<Removed> {
  const removed:Removed={infoFields:[],xmp:0,javascript:0,attachments:0,thumbnails:0,comments:0};
  const info=doc.context.lookup(doc.context.trailerInfo.Info);
  if(info instanceof PDFDict){removed.infoFields=info.keys().map(key=>key.decodeText());for(const key of info.keys())info.delete(key);}
  delete doc.context.trailerInfo.Info;
  // Count each physical stream/action once, including objects linked through name trees.
  const attachments=new Set<PDFObject>(),xmp=new Set<PDFObject>(),scripts=new Set<PDFObject>();
  const objects=doc.context.enumerateIndirectObjects().map(([,object])=>object),visited=new Set<PDFObject>();
  for(let i=0;i<objects.length;i++){
    if(i>1000000)throw {code:'invalid-pdf'};
    const object=objects[i]!;if(visited.has(object))continue;visited.add(object);
    if(object instanceof PDFArray){objects.push(...object.asArray());continue;}
    const dict=object instanceof PDFRawStream?object.dict:object;
    if(!(dict instanceof PDFDict))continue;
    objects.push(...dict.values());
    const metadata=dict.lookup(N('Metadata'));if(metadata){xmp.add(metadata);if(metadata instanceof PDFRawStream)metadata.updateContents(new Uint8Array());dict.delete(N('Metadata'));}
    if(dict.lookup(N('Type'))===N('Metadata')){xmp.add(object);if(object instanceof PDFRawStream)object.updateContents(new Uint8Array());}
    if(dict.lookup(N('Type'))===N('EmbeddedFile')){attachments.add(object);if(object instanceof PDFRawStream)object.updateContents(new Uint8Array());}
    if(dict.lookup(N('S'))===N('JavaScript')){scripts.add(object);dict.delete(N('JS'));dict.delete(N('S'));dict.delete(N('Next'));}
    // Embedded file name trees and associated-file links can occur at document and page levels.
    dict.delete(N('EmbeddedFiles'));dict.delete(N('AF'));dict.delete(N('EF'));
    if(i%100===0)await step(ctx,i,objects.length);
  }
  const names=doc.catalog.lookup(N('Names'));if(names instanceof PDFDict)names.delete(N('JavaScript'));
  doc.catalog.delete(N('Collection'));
  if(removeComments)doc.catalog.delete(N('AcroForm'));
  for(let i=0;i<doc.getPageCount();i++){
    const node=doc.getPage(i).node;
    if(node.has(N('Thumb'))){removed.thumbnails++;node.delete(N('Thumb'));}
    const annots=node.lookup(N('Annots'));
    if(annots instanceof PDFArray){
      for(let index=annots.size()-1;index>=0;index--){
        const item=annots.lookup(index);
        if(removeComments){removed.comments++;annots.remove(index);}
        else if(item instanceof PDFDict&&item.lookup(N('Subtype'))===N('FileAttachment'))annots.remove(index);
      }
      if(!annots.size())node.delete(N('Annots'));
    }
    await step(ctx,i+1,doc.getPageCount());
  }
  removed.xmp=xmp.size;removed.attachments=attachments.size;removed.javascript=scripts.size;
  prune(doc,ctx);return removed;
}
