/** Read a dropped folder in batches. The extra file lets intake report its count limit. */
export async function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items ?? []].map(item => item.webkitGetAsEntry?.()).filter((entry): entry is FileSystemEntry => !!entry);
  if (!entries.some(entry => entry.isDirectory)) return [...data.files];
  const files: File[] = [];
  async function visit(entry: FileSystemEntry, prefix: string): Promise<void> {
    if (files.length > 500) return;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve,reject) => (entry as FileSystemFileEntry).file(resolve,reject));
      const local=new File([file],file.name,{type:file.type,lastModified:file.lastModified});
      Object.defineProperty(local,'webkitRelativePath',{value:prefix+file.name});
      files.push(local);
    } else if (entry.isDirectory) {
      const reader=(entry as FileSystemDirectoryEntry).createReader();
      while(files.length<=500) {
        const batch=await new Promise<FileSystemEntry[]>((resolve,reject)=>reader.readEntries(resolve,reject));
        if(!batch.length)break;
        for(const child of batch)await visit(child,prefix+entry.name+'/');
      }
    }
  }
  for(const entry of entries)await visit(entry,'');return files;
}
