declare module 'mammoth' {
  interface Image { contentType: string; readAsArrayBuffer(): Promise<ArrayBuffer> }
  const mammoth: { convertToHtml(input: {arrayBuffer: ArrayBuffer;buffer:Uint8Array}, options: {externalFileAccess: boolean; includeEmbeddedStyleMap: boolean; convertImage: unknown}): Promise<{value:string;messages:unknown[]}>; images: {imgElement(fn:(image:Image)=>Promise<{src:string}>):unknown} };
  export default mammoth;
}
