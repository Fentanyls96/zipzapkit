/** Bounded incremental scanner for placement operators. Strings and composites stay opaque.
 * Unlike the fork's eager extraction parser, every branch advances or fails on malformed syntax. */
export type Operand=number|{type:'name';value:string}|null;
const whitespace=(byte:number|undefined)=>byte!==undefined&&[0,9,10,12,13,32].includes(byte);
const delimiter=(byte:number|undefined)=>byte===undefined||whitespace(byte)||[40,41,60,62,91,93,123,125,47,37].includes(byte);
export function* contentOperations(bytes:Uint8Array):Generator<{name:string;args:Operand[]}> {
  let offset=0,budget=0;
  function spaces(){while(offset<bytes.length){if(whitespace(bytes[offset]))offset++;else if(bytes[offset]===37){while(offset<bytes.length&&![10,13].includes(bytes[offset]!))offset++;}else break;}}
  function token(depth=0):{word?:string;value?:Operand} {
    if(depth>64||++budget>1000000)throw {code:'render-too-large'};
    spaces();const byte=bytes[offset];if(byte===undefined)throw {code:'invalid-pdf'};
    if(byte===40){
      offset++;let nesting=1;
      while(offset<bytes.length&&nesting){const char=bytes[offset++];if(char===92){if(bytes[offset]===13&&bytes[offset+1]===10)offset+=2;else if(offset<bytes.length)offset++;}else if(char===40){if(++nesting>64)throw {code:'render-too-large'};}else if(char===41)nesting--;}
      if(nesting)throw {code:'invalid-pdf'};return {value:null};
    }
    if(byte===60&&bytes[offset+1]!==60){
      offset++;while(offset<bytes.length&&bytes[offset]!==62){if(!whitespace(bytes[offset])&&!/[0-9a-f]/i.test(String.fromCharCode(bytes[offset]!)))throw {code:'invalid-pdf'};offset++;}
      if(bytes[offset++]!==62)throw {code:'invalid-pdf'};return {value:null};
    }
    if(byte===91||byte===60){
      const dict=byte===60;offset+=dict?2:1;
      while(offset<bytes.length){spaces();if(dict?bytes[offset]===62&&bytes[offset+1]===62:bytes[offset]===93){offset+=dict?2:1;return {value:null};}token(depth+1);}
      throw {code:'invalid-pdf'};
    }
    if(byte===47){
      const start=++offset;while(offset<bytes.length&&!delimiter(bytes[offset]))offset++;
      if(offset-start>1024)throw {code:'invalid-pdf'};
      const value=new TextDecoder().decode(bytes.subarray(start,offset)).replace(/#([a-f0-9]{2})/gi,(_,hex:string)=>String.fromCharCode(parseInt(hex,16)));
      return {value:{type:'name',value}};
    }
    if(delimiter(byte))throw {code:'invalid-pdf'};
    const start=offset++;while(offset<bytes.length&&!delimiter(bytes[offset]))offset++;
    if(offset-start>1024)throw {code:'invalid-pdf'};
    const word=new TextDecoder().decode(bytes.subarray(start,offset));
    if(/^[+\-.\d]/.test(word)){
      if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)||!Number.isFinite(Number(word)))throw {code:'invalid-pdf'};
      return {value:Number(word)};
    }
    return {word};
  }
  let args:Operand[]=[];
  while(offset<bytes.length){
    spaces();if(offset>=bytes.length)break;
    const item=token();
    if(item.word===undefined){if(args.length>=64)throw {code:'invalid-pdf'};args.push(item.value??null);continue;}
    if(['true','false','null'].includes(item.word)){if(args.length>=64)throw {code:'invalid-pdf'};args.push(null);continue;}
    // Binary inline data has no reliable length. Keep all image streams on this page intact.
    if(item.word==='BI')throw {code:'inline-image'};
    yield {name:item.word,args};args=[];
  }
}
