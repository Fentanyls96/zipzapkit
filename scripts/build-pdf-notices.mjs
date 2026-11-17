import {readFile,readdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const root=resolve('.'),seen=new Set(),notices=[];
async function notice(directory,label){
 const names=await readdir(directory),file=names.find(name=>/^licen[sc]e(?:\..*)?$/i.test(name));
 if(file)notices.push(`${label}\n${await readFile(resolve(directory,file),'utf8')}`);
}
async function walk(directory){
 if(seen.has(directory))return;seen.add(directory);
 const pkg=JSON.parse(await readFile(resolve(directory,'package.json'),'utf8'));
 if(!pkg.name.startsWith('@repo/'))await notice(directory,`${pkg.name} ${pkg.version}`);
 for(const name of Object.keys({...pkg.dependencies,...pkg.peerDependencies})){
  if(name==='@repo/core'){await walk(resolve(root,'packages/core'));continue;}
  let from=directory;while(!existsSync(resolve(from,'node_modules',name,'package.json'))){const parent=dirname(from);if(parent===from)throw Error(name);from=parent;}
  await walk(resolve(from,'node_modules',name));
 }
}
await walk(resolve(root,'packages/tools/pdf-kit'));
for(const name of ['upng','standard-fonts'])await notice(resolve(root,`node_modules/@cantoo/pdf-lib/src/packages/${name}`),`Vendored Cantoo ${name}`);
await writeFile('apps/web/public/notices/pdf-runtime.txt',notices.join('\n\n────────────────────────────────────────\n\n'));
console.log(`Generated PDF runtime notices for ${notices.length} packages and vendored components`);
