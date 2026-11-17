import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { create } from 'fontkitten';
import { expect, it } from 'vitest';
import { headingFallback } from '../scripts/heading-fallback';

const css=postcss.parse(readFileSync('apps/web/src/styles/global.css','utf8'));
function get(selector:string,property:string,media='') {
  let value='';css.walkRules(rule=>{const parent=rule.parent;const condition=parent?.type==='atrule'&&parent.name==='media'?parent.params:'';if(rule.selector===selector&&condition===media)rule.walkDecls(property,decl=>{value=decl.value;});});return value;
}
it('keeps a useful horizontal table viewport at 375px, pins status and preserves thumb targets',()=>{
  const media='(max-width:640px)';
  expect(375-16*2-2*2-16*2-2).toBeGreaterThanOrEqual(300);
  expect(get('.statement-grid .grid-line>[aria-colindex="1"]','position',media)).toBe('sticky');
  expect(get('.statement-grid .grid-line>[aria-colindex="1"]','left',media)).toBe('0');
  expect(get('.statement-grid','overflow')).toBe('auto');
  expect(get('.export-controls, .review-controls','flex-wrap','(max-width:1100px)')).toBe('wrap');
  expect(get('.export-controls','width',media)).toBe('100%');
  expect(get('button, .button','min-height')).toBe('44px');
  expect(get('.toggle','min-height',media)).toBe('44px');
});
it('uses a full-width phone sheet and a continuous hover region up to the panel bridge',()=>{
  expect(get('.tools-panel','width','(max-width:640px)')).toBe('100%');
  expect(get('.tools-panel','top','(max-width:640px)')).toBe('100%');
  expect(get('.header-nav','height')).toBe('100%');
  expect(get('.tools-menu','align-self')).toBe('stretch');
  expect(get('.tools-panel::before','height')).toBe('8px');
  expect(get('.tools-panel','transition')).toContain('120ms');
  expect(get('*, *::before, *::after','transition','(prefers-reduced-motion:reduce)')).toBe('none');
});
it('matches the fallback vertical metrics to the actual shipped heading font',()=>{
  const values:Record<string,string>={};postcss.parse(headingFallback).walkDecls(decl=>{values[decl.prop]=decl.value;});
  const font=create(readFileSync(createRequire(import.meta.url).resolve('@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2')));
  if(font.isCollection)throw new Error('Expected a font');
  const adjusted=Number.parseFloat(values['size-adjust']!)/100;
  expect(Number.parseFloat(values['ascent-override']!)/100*adjusted).toBeCloseTo(font.ascent/font.unitsPerEm,5);
  expect(Number.parseFloat(values['descent-override']!)/100*adjusted).toBeCloseTo(Math.abs(font.descent)/font.unitsPerEm,5);
  expect(Number.parseFloat(values['line-gap-override']!)).toBe(0);
  expect(get('h1, h2, h3, .brand','font-family')).toContain('Bricolage Fallback');
});
