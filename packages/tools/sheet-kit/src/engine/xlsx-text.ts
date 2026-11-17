import { unzipSync } from 'fflate';
/** ExcelJS decodes OOXML escapes in shared strings, but leaves inline strings
 * unchanged. Remember only inline cells containing escapes, avoiding a second
 * decode of a shared string such as the literal _x0041_. */
export function inlineEscapes(bytes:Uint8Array):Map<number,Set<string>>{
  const result=new Map<number,Set<string>>();
  const parts=unzipSync(bytes,{filter:file=>/^xl\/(?:worksheets\/[^/]+\.xml|workbook\.xml|_rels\/workbook\.xml\.rels)$/.test(file.name)});
  const decode=(name:string)=>new TextDecoder().decode(parts[name]??new Uint8Array());
  const attribute=(tag:string,key:string)=>tag.match(new RegExp(`(?:^|\\s)${key}=["']([^"']*)["']`))?.[1];
  const rels=new Map<string,string>();
  for(const match of decode('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)\/?\s*>/g)){
    const id=attribute(match[1]!,'Id'),target=attribute(match[1]!,'Target');
    if(id&&target){const path:string[]=[];for(const piece of (target.startsWith('/')?target.slice(1):'xl/'+target).split('/')){if(piece==='..')path.pop();else if(piece&&piece!=='.')path.push(piece);}rels.set(id,path.join('/'));}
  }
  for(const match of decode('xl/workbook.xml').matchAll(/<sheet\b([^>]*)\/?\s*>/g)){
    const id=Number(attribute(match[1]!,'sheetId')),relationship=attribute(match[1]!,'r:id'),file=rels.get(relationship??'');if(!file)continue;
    const cells=new Set<string>();
    for(const cell of decode(file).matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)){
      const type=attribute(cell[1]!,'t'),address=attribute(cell[1]!,'r');
      if(address&&(type==='inlineStr'||type==='str')&&/_x[\da-f]{4}_/i.test(cell[2]!))cells.add(address);
    }
    result.set(id,cells);
  }
  return result;
}
export function address(row:number,col:number){let n=col,label='';while(n){n--;label=String.fromCharCode(65+n%26)+label;n=Math.floor(n/26);}return label+row;}
