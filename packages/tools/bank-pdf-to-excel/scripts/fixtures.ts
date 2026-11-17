import { readFile, readdir } from 'node:fs/promises';
import { fixtureSpecs, type ExpectedFixture } from '../fixtures/generate.mjs';

/** Both independently authored and original fixtures run through the same oracle. */
export async function evaluationFixtures(): Promise<{id:string;pdf:URL;expected:ExpectedFixture}[]> {
  const cases=fixtureSpecs.map(({id})=>({id,directory:'generated'}));
  for(const name of (await readdir(new URL('../fixtures/reviewer/',import.meta.url))).sort())if(name.endsWith('.json'))cases.push({id:name.slice(0,-5),directory:'reviewer'});
  return Promise.all(cases.map(async ({id,directory})=>({id,pdf:new URL(`../fixtures/${directory}/${id}.pdf`,import.meta.url),expected:JSON.parse(await readFile(new URL(`../fixtures/${directory}/${id}.json`,import.meta.url),'utf8')) as ExpectedFixture})));
}
