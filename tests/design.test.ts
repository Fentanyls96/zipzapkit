import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { manifest as bank } from '../packages/tools/bank-pdf-to-excel/src/manifest';
import { manifest as image } from '../packages/tools/image-convert/src/manifest';
import { messages } from '../apps/web/src/messages/en';
import { discovery } from '../apps/web/src/messages/discovery/en';
import { firstScreenWords, voiceProblems, faqProblems, pageVoiceProblems } from '../scripts/design-checks';
import { componentTruthProblems, htmlTruthProblems, truthProblems } from '../scripts/truth-gate';
import { formatDuration } from '../apps/web/src/duration';
import { allowedLicense } from '../scripts/check-licenses.mjs';

const tokens = Object.fromEntries([...readFileSync('apps/web/src/styles/tokens.css','utf8').matchAll(/--([\w-]+):\s*(#[\da-f]+)/gi)].map(match=>[match[1]!,match[2]!]));
const luminance = (hex:string) => {
  const rgb = hex.slice(1).match(/../g)!.map(value=>parseInt(value,16)/255).map(value=>value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4);
  return rgb[0]!*.2126 + rgb[1]!*.7152 + rgb[2]!*.0722;
};
const contrast = (a:string,b:string) => {const x=luminance(tokens[a]!),y=luminance(tokens[b]!);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};

describe('brief colour and contrast contract',()=>{
  it('keeps SVG rendering in approved build tooling',()=>{
    const pkg=JSON.parse(readFileSync('package.json','utf8'));
    const tool=JSON.parse(readFileSync('node_modules/@resvg/resvg-js/package.json','utf8'));
    expect(pkg.devDependencies['@resvg/resvg-js']).toBe(tool.version);
    expect(pkg.dependencies?.['@resvg/resvg-js']).toBeUndefined();
    expect(allowedLicense(tool.license)).toBe(true);
  });
  it('uses exactly the specified tokens',()=>{
    expect(tokens).toEqual({paper:'#FFFFFF',mist:'#F8F7FC',line:'#E6E3F1','line-strong':'#CFCAE3',ink:'#1F1B4D','ink-hover':'#2B2777','ink-soft':'#55507A',zap:'#6D4BC3','zap-deep':'#5A3BB0','zap-wash':'#F8F6FF',vault:'#10B981',alert:'#DC2626','type-image':'#7C3AED','type-table':'#047857','type-doc':'#2563EB','type-zip':'#B45309',blush:'#F9A8B4',kraft:'#E69A26','kraft-light':'#F7C773','kraft-shade':'#BC6B1A','kraft-flap':'#EFAE3D','kraft-deep':'#CB7A1E','ink-art':'#20173C','vault-art':'#39C885','vault-light-art':'#75E09B','vault-shade-art':'#2CA87B','shadow-art':'#DDE4EC','blush-art':'#FF8776'});
  });
  // Includes stripes, selection, errors, disabled buttons and both button fills.
  it.each([
    ['ink','paper'],['ink','mist'],['ink','zap-wash'],['paper','zap'],['paper','zap-deep'],['paper','ink'],
    ['ink-soft','paper'],['ink-soft','mist'],['ink-soft','zap-wash'],
    ['alert','paper'],['alert','mist'],['alert','zap-wash'],
    ['vault','ink'],
  ])('%s text on %s meets AA', (text,background)=>{
    expect(contrast(text,background)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([['ink','paper'],['ink','mist'],['ink','zap-wash'],['zap','paper'],['zap','zap-wash'],['zap-deep','paper'],['paper','zap'],['ink-soft','paper'],['vault','ink']])('%s control indicator on %s meets AA', (indicator,background)=>{
    expect(contrast(indicator,background)).toBeGreaterThanOrEqual(3);
  });
  it('keeps the focus ring visible with an ink surround and stops all motion when requested',()=>{
    const css=readFileSync('apps/web/src/styles/global.css','utf8');
    expect(css).toContain('outline: 3px solid var(--zap-deep)');
    expect(css).toContain('box-shadow: 0 0 0 6px var(--ink)');
    expect(css).not.toMatch(/prefers-color-scheme/);
    expect(css).toContain('animation: none !important');
    expect(css).toContain('transform: none !important');
  });
});

describe('copy guard',()=>{
  it('checks the complete About and 404 voice and rejects technical or long copy',()=>{
    expect(pageVoiceProblems({headings:[discovery.aboutTitle,discovery.howLocal,discovery.yourFiles,discovery.operator,discovery.contact,discovery.legal],lines:[discovery.aboutIntro,discovery.localExplanation,discovery.yourFilesBody,discovery.contactBody],buttons:[]})).toEqual([]);
    expect(pageVoiceProblems({headings:[messages.notFoundTitle],lines:[messages.notFoundBody],buttons:[messages.goHome]})).toEqual([]);
    for(const text of ['Processing runs in a worker, separate from the page.','Temporary files use page memory.','Simply choose a file!','This supporting sentence keeps going until it has far too many words today.']) {
      expect(pageVoiceProblems({headings:[],lines:[text],buttons:[]}).length,text).toBeGreaterThan(0);
    }
    expect(pageVoiceProblems({headings:['One two three four five six seven'],lines:[],buttons:['One two three four']})).toHaveLength(2);
  });
  it('checks tool UI, FAQ and shell messages, including preset first screens',()=>{
    expect(voiceProblems([messages,discovery])).toEqual([]);
    for(const manifest of [bank,image]) {
      const content=manifest.content.en;
      expect(voiceProblems([content.ui,content.faq])).toEqual([]);
      expect(faqProblems(content.faq)).toEqual([]);
      for(const copy of [content,...manifest.presets.map(preset=>preset.content.en!)]) {
        expect(copy.h1!.trim().split(/\s+/).length).toBeLessThanOrEqual(6);
        expect(copy.tagline!.trim().split(/\s+/).length).toBeLessThanOrEqual(12);
        expect(copy.h1+' '+copy.tagline).not.toMatch(firstScreenWords);
      }
    }
    expect(voiceProblems({button:'Just try it!'})).toHaveLength(2);
    expect(faqProblems([{q:'Why?',a:'One. Two. Three.'}])).toHaveLength(1);
  });
  it('accepts only the shared formatter display form of a configured file limit',()=>{
    expect(truthProblems('52 MB',[bank])).toEqual([]);
    expect(truthProblems('42 MB',[image])).toEqual([]);
    for(const text of ['52 MB/s','52 million bytes','42 MB','50 MB'])expect(truthProblems(text,[bank]).length).toBeGreaterThan(0);
  });
  it('treats responsive media conditions as layout while checking visible quantities',()=>{
    expect(componentTruthProblems('<source media="(max-width: 640px)" />',[image])).toEqual([]);
    expect(componentTruthProblems('<span>640px</span>',[image])).toContain('Unsupported quantity: 640px');
  });
  it('allows the measured formatter in components and rejects static or unformatted durations',()=>{
    expect(formatDuration(38)).toBe('38 ms');expect(formatDuration(400)).toBe('0.4 s');
    expect(formatDuration(1834)).toBe('1.8 s');
    expect(componentTruthProblems('const text = `Done in ${formatDuration(elapsed)}`',[image])).toEqual([]);
    expect(componentTruthProblems('const text = `Done in ${elapsed} ms`',[image])).toContain('Runtime durations must use formatDuration');
    expect(componentTruthProblems('const text = `Done in ${400} ms`',[image]).length).toBeGreaterThan(0);
    expect(componentTruthProblems('const text = "Done in 0.4 s"',[image]).length).toBeGreaterThan(0);
    expect(htmlTruthProblems('<p>Done in 38 ms</p>',[image]).length).toBeGreaterThan(0);
    const measured=structuredClone(image);measured.benchmarks=[{label:'Fixture',inputBytes:1000,medianMs:38,runs:1,device:'Fixture',measuredAt:'2026-11-16'}];
    expect(htmlTruthProblems('<p>Done in 38 ms</p>',[measured])).toContain('Completion durations are runtime only');
  });
});
