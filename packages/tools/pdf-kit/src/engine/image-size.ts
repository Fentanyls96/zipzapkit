/** Header checks happen before a platform decoder can allocate a hostile raster. */
export function imageSize(bytes:Uint8Array,type:'image/png'|'image/jpeg') {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  function size(width:number,height:number){if(!width||!height||width*height>40000000)throw {code:'render-too-large'};return {width,height};}
  if(type==='image/png'){
    if(bytes.length<24||![137,80,78,71,13,10,26,10].every((n,i)=>n===bytes[i]))throw {code:'image-invalid'};
    return size(view.getUint32(16),view.getUint32(20));
  }
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)throw {code:'image-invalid'};
  let offset=2;
  while(offset+3<bytes.length){
    if(bytes[offset++]!==255)throw {code:'image-invalid'};
    while(bytes[offset]===255)offset++;
    const marker=bytes[offset++];if(marker===undefined||marker===217||marker===218)break;
    if(marker===1||(marker>=208&&marker<=215))continue;
    if(offset+2>bytes.length)break;
    const length=view.getUint16(offset);if(length<2||offset+length>bytes.length)break;
    if(marker>=192&&marker<=207&&![196,200,204].includes(marker)){
      if(length<8)break;return size(view.getUint16(offset+5),view.getUint16(offset+3));
    }
    offset+=length;
  }
  throw {code:'image-invalid'};
}
