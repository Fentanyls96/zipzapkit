// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const css = postcss.parse(read('apps/web/src/styles/global.css'));
function declaration(selector: string, property: string, media = '') {
  let value: string | undefined;
  css.walkRules(rule => {
    const parent = rule.parent;
    const condition = parent?.type === 'atrule' && parent.name === 'media' ? parent.params : '';
    if (rule.selector === selector && condition === media) rule.walkDecls(property, decl => { value = decl.value; });
  });
  return value;
}

describe('reviewer visual requirements without a browser', () => {
  it('lists each action with a name and a quieter hint, one column on phones',()=>{
    expect(declaration('.item-name','font-weight')).toBe('600');
    expect(declaration('.item-hint','color')).toBe('var(--ink-soft)');
    expect(declaration('.directory-presets a','min-height')).toBe('44px');
    expect(declaration('.directory-columns','grid-template-columns','(max-width:640px)')).toBe('minmax(0, 1fr)');
    expect(declaration('.action-picker','grid-template-columns','(max-width:640px)')).toBe('1fr');
    expect(declaration('.action-hint','color')).toBe('var(--ink-soft)');
  });
  it("uses the owner's logo in the header and its kitten badge for every icon (brief v4.2)", () => {
    expect(read('apps/web/src/layouts/Layout.astro')).toContain("../brand/logo.json");
    expect(read('apps/web/src/layouts/Layout.astro')).not.toContain('favicon.svg');
    expect(read('scripts/build-logo.mjs')).toContain('docs/design/logo-source.jpg');
    expect(read('scripts/generate-icons.mjs')).toContain('apps/web/src/brand/icon-badge.png');
  });
  it('keeps the two desktop controls groups together and the reset action quiet', () => {
    expect(declaration('.statement-controls', 'flex-wrap')).toBe('nowrap');
    expect(declaration('.statement-controls', 'justify-content')).toBe('space-between');
    expect(declaration('.export-controls, .review-controls', 'flex-wrap')).toBe('nowrap');
    expect(declaration('.export-controls, .review-controls', 'white-space')).toBe('nowrap');
    expect(declaration('.review-controls', 'margin-left')).toBe('auto');
    expect(declaration('.statement-controls', 'flex-wrap', '(max-width:1100px)')).toBe('wrap');
    expect(declaration('.reset-link', 'background')).toBe('transparent');
    expect(declaration('.reset-link', 'text-decoration')).toBe('underline');
  });
});
