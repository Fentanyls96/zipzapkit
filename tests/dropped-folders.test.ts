import { File as NodeFile } from 'node:buffer';
import { afterEach,expect,it,vi } from 'vitest';
import { droppedFiles } from '../apps/web/src/dropped-files';
afterEach(()=>vi.unstubAllGlobals());
function file(name:string):FileSystemEntry {return {isFile:true,isDirectory:false,name,file:(done:(file:File)=>void)=>done(new NodeFile(['content'],name) as unknown as File)} as unknown as FileSystemEntry;}
function folder(name:string,batches:FileSystemEntry[][]):FileSystemEntry{return {isFile:false,isDirectory:true,name,createReader:()=>{let n=0;return {readEntries:(done:(entries:FileSystemEntry[])=>void)=>done(batches[n++]??[])};}} as unknown as FileSystemEntry;}
it('walks all directory batches and retains optional nested folder names',async()=>{
 vi.stubGlobal('File',NodeFile);const root=folder('Notes',[[file('one.txt')],[folder('Inside',[[file('two.txt')]])]]),data={items:[{webkitGetAsEntry:()=>root}],files:[]} as unknown as DataTransfer;
 const files=await droppedFiles(data);expect(files.map(file=>file.webkitRelativePath)).toEqual(['Notes/one.txt','Notes/Inside/two.txt']);expect(await files[1]!.text()).toBe('content');
});
it('stops at the extra file needed to report a folder count limit',async()=>{
 vi.stubGlobal('File',NodeFile);const root=folder('Many',[Array.from({length:800},(_,i)=>file(`${i}.txt`))]);const files=await droppedFiles({items:[{webkitGetAsEntry:()=>root}],files:[]} as unknown as DataTransfer);expect(files).toHaveLength(501);
});
it('retains regular drops and propagates a directory read failure',async()=>{
 const regular=new NodeFile(['a'],'one.txt') as unknown as File;expect(await droppedFiles({files:[regular]} as unknown as DataTransfer)).toEqual([regular]);
 const broken={isDirectory:true,createReader:()=>({readEntries:(_ok:unknown,bad:(error:Error)=>void)=>bad(new Error('unreadable'))})} as unknown as FileSystemEntry;
 await expect(droppedFiles({items:[{webkitGetAsEntry:()=>broken}],files:[]} as unknown as DataTransfer)).rejects.toThrow('unreadable');
});
