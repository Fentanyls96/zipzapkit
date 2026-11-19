import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

// Packages whose npm licence field passes but which ship code under licences we exclude (LAME and FFmpeg are LGPL/GPL).
// Planner research 2026-11-19: @mediabunny/mp3-encoder, @mediabunny/aac-encoder and @mediabunny/ac3 bundle LGPL encoders.
export const banned = ['@mediabunny/mp3-encoder', '@mediabunny/aac-encoder', '@mediabunny/ac3', '@mediabunny/server', 'node-av', 'ffmpeg-static', '@ffmpeg/ffmpeg', '@ffmpeg/core', 'fluent-ffmpeg', 'lamejs'];
const allowed = new Set(['MIT','Apache-2.0','BSD-2-Clause','BSD-3-Clause','ISC','MPL-2.0','Zlib','OFL-1.1','CC0-1.0','Unlicense','0BSD','BlueOak-1.0.0','Python-2.0','CC-BY-4.0']);
// Parse SPDX AND/OR expressions, preserving parentheses. Unknown IDs fail closed.
export function allowedLicense(expression) {
  if (typeof expression !== 'string') return false;
  const tokens=expression.match(/\(|\)|[^\s()]+/g)??[];
  let index=0;
  const atom=()=>{if(tokens[index]==='('){index++;const result=or();if(tokens[index++]!==')')throw new Error();return result;}const id=tokens[index++];if(!id||['AND','OR',')'].includes(id))throw new Error();return allowed.has(id);};
  const and=()=>{let value=atom();while(tokens[index]==='AND'){index++;const next=atom();value=value&&next;}return value;};
  const or=()=>{let value=and();while(tokens[index]==='OR'){index++;const next=and();value=value||next;}return value;};
  try {const result=or();return index===tokens.length&&result;}catch{return false;}
}
export async function auditLicenses() {
  const root=resolve('.');
  const evidence=JSON.parse(await readFile(resolve(root,'scripts/license-evidence.json'),'utf8'));
  async function packageLicense(pkg,path){
    const proof=evidence[`${pkg.name}@${pkg.version}`];
    if(!proof || proof.declared!==pkg.license)return pkg.license;
    const actual=await readFile(resolve(path,proof.file)).catch(()=>new Uint8Array());
    return createHash('sha256').update(actual).digest('hex')===proof.sha256 ? proof.spdx : pkg.license;
  }
  const lock=JSON.parse(await readFile(resolve(root,'package-lock.json'),'utf8'));
  const readPackage=async path=>existsSync(resolve(path,'package.json'))?JSON.parse(await readFile(resolve(path,'package.json'),'utf8')):lock.packages[relative(root,path).split('\\').join('/')];
  const paths=[];
  for(const base of ['packages','packages/tools','apps','workers'])for(const name of await readdir(base)){const path=resolve(base,name);if(existsSync(resolve(path,'package.json')))paths.push(path);}
  const local=new Map(await Promise.all(paths.map(async path=>[(await readPackage(path)).name,path])));
  function locate(name,from){let current=from;while(true){const path=resolve(current,'node_modules',name);if(existsSync(resolve(path,'package.json'))||lock.packages[relative(root,path).split('\\').join('/')])return path;const parent=dirname(current);if(parent===current)return undefined;current=parent;}}
  const problems=[];const checked=new Set();
  async function visit(name,from,optional=false,toolDependencies){
    const path=local.get(name)??locate(name,from);
    if(!path){problems.push(`Cannot determine license: missing ${name}${optional ? " (optional)" : ""}`);return;}
    const pkg=await readPackage(path);
    // Private workspace code is not a third-party dependency. Never exempt external packages.
    if(banned.includes(name))problems.push(`Banned package (ships LGPL/GPL code): ${name}@${pkg.version}`);
    if(!local.has(name)) {
      toolDependencies?.add(name);
      if(!allowedLicense(await packageLicense(pkg,path)))problems.push(`Disallowed or undetermined license: ${name}@${pkg.version}: ${JSON.stringify(pkg.license)}`);
    } else if(pkg.license !== 'UNLICENSED') problems.push(`Private workspace must be UNLICENSED: ${name}`);
    const key=`${path}:${toolDependencies?.toolId??'shell'}`;if(checked.has(key))return;checked.add(key);
    const dependencies={...pkg.dependencies,...pkg.peerDependencies};
    for(const child of Object.keys(dependencies))await visit(child,path,Boolean(pkg.peerDependenciesMeta?.[child]?.optional),toolDependencies);
    for(const child of Object.keys(pkg.optionalDependencies??{}))await visit(child,path,true,toolDependencies);
  }
  for(const path of [root,...paths]){
    const pkg=await readPackage(path);const isTool=path.includes('/packages/tools/');
    const dependencies=isTool?new Set():undefined;if(dependencies)dependencies.toolId=pkg.name;
    for(const name of Object.keys({...pkg.dependencies,...pkg.peerDependencies}))await visit(name,path,false,dependencies);
    for(const name of Object.keys(pkg.optionalDependencies??{}))await visit(name,path,true,dependencies);
    if(isTool){
      const {manifest}=await import(pathToFileURL(resolve(path,'src/manifest.ts')).href);
      for(const dependency of manifest.dependencies){
        if(!allowedLicense(dependency.spdx))problems.push(`Manifest ${manifest.id}: disallowed SPDX ${dependency.name}: ${dependency.spdx}`);
        const installed=local.get(dependency.name)??locate(dependency.name,path);
        if(installed&&await packageLicense(await readPackage(installed),installed)!==dependency.spdx)problems.push(`Manifest ${manifest.id}: SPDX does not match ${dependency.name}`);
      }
      for(const name of dependencies)if(!manifest.dependencies.some(item=>item.name===name))problems.push(`Manifest ${manifest.id}: missing production dependency ${name}`);
    }
  }
  return {problems:[...new Set(problems)],checked:checked.size};
}
if(import.meta.url===pathToFileURL(resolve(process.argv[1]??'')).href){
  const {problems,checked}=await auditLicenses();
  if(problems.length){console.error(problems.join('\n'));process.exitCode=1;}
  else console.log(`License audit passed (${checked} production package contexts; tool runtime closure recorded)`);
}
