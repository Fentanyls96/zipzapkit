import {readFile,readdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const root=resolve('.'),seen=new Set(),notices=[];
async function walk(directory){
 if(seen.has(directory))return;seen.add(directory);
 const pkg=JSON.parse(await readFile(resolve(directory,'package.json'),'utf8'));
 if(!pkg.name.startsWith('@repo/')){
  const names=await readdir(directory),file=names.find(name=>/^licen[sc]e(?:\..*)?$/i.test(name))??names.find(name=>/^copying(?:\..*)?$/i.test(name));
  let text=file ? await readFile(resolve(directory,file),'utf8') : '';
  if(!text){const readme=names.find(name=>/^readme(?:\..*)?$/i.test(name));if(readme)text=(await readFile(resolve(directory,readme),'utf8')).match(/(?:^|\n)#+\s*(?:license|copyright)[\s\S]*/i)?.[0]??'';}
  if(!text)throw Error(`Missing license notice: ${pkg.name}`);
  notices.push(`${pkg.name} ${pkg.version}\n${text}`);
 }
 for(const name of Object.keys({...pkg.dependencies,...pkg.peerDependencies})){
  if(name==='@repo/core'){await walk(resolve(root,'packages/core'));continue;}
  let from=directory;while(!existsSync(resolve(from,'node_modules',name,'package.json'))){const parent=dirname(from);if(parent===from)throw Error(name);from=parent;}
  await walk(resolve(from,'node_modules',name));
 }
}
await walk(resolve(root,'packages/tools/doc-text'));
await writeFile('apps/web/public/notices/doc-text.txt',notices.join('\n\n────────────────────────────────────────\n\n'));
console.log(`Generated document notices for ${notices.length} dependencies`);
