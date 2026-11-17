// @vitest-environment jsdom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { resolveContent } from '@repo/core';
import ToolIsland from '../apps/web/src/components/ToolIsland';
import SceneReview from '../apps/web/src/components/SceneReview';
import { manifest } from '../packages/tools/image-convert/src/manifest';
import { messages as m } from '../apps/web/src/messages/en';

const matchMedia = (reduced = false) => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: reduced, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); history.replaceState(null, '', '/'); });
it.each([null, ...manifest.presets])('renders the image scene and label controls for $id', preset => {
  const content = resolveContent(manifest, 'en', preset);
  const parent = document.createElement('div');
  parent.innerHTML = renderToStaticMarkup(<ToolIsland manifest={manifest} preset={preset} />);
  const scene = parent.querySelector('[data-box-scene]')!, label = scene.querySelector('.box-label')!;
  expect(scene.getAttribute('data-state')).toBe('idle');
  expect(scene.querySelector('.box-title')!.textContent).toBe('Drop your images.');
  // The button and the hint follow the action's own file limit in the manifest.
  const limit = manifest.actions.find(action => action.presetId === preset?.id)?.maxFiles ?? Math.max(1, ...manifest.actions.map(action => action.maxFiles));
  expect(label.querySelector('button')!.textContent).toBe(limit > 1 ? m.chooseMany : m.choose);
  expect(label.querySelectorAll('button')).toHaveLength(1);
  expect(label.querySelector('.label-hint')!.textContent).toBe(`${content.ui.dropHint}. ${limit > 1 ? m.dropLimitMany.replace('{n}', String(limit)) : m.dropLimitOne}`);
  expect(label.querySelector('input')!.accept).toBe(''); // Checksums accept any file type.
  expect(label.querySelector('input')!.multiple).toBe(true);
  expect(label.textContent).not.toContain('Try a sample');
});
it('renders five frozen real scenes and the real compact strip at both sizes', () => {
  matchMedia();
  const { container } = render(<SceneReview />);
  expect(container.querySelectorAll('[data-review-state]')).toHaveLength(10);
  for (const state of ['idle','over','working','done','error']) {
    for (const card of container.querySelectorAll(`[data-review-state=${state}]`)) {
      expect(card.querySelector('.box-scene')!.getAttribute('data-state')).toBe(state);
      expect(card.querySelector('.box-scene')!.getAttribute('data-frozen')).toBe('true');
      expect(card.querySelectorAll('.box-label button')).toHaveLength(2);
    }
  }
  expect(container.querySelectorAll('.box-scene-compact')).toHaveLength(2);
  expect(screen.getAllByRole('heading', { name: '1 image in the box' })).toHaveLength(2);
  expect(screen.getByText(m.sceneReview.frozen)).toBeTruthy();
  expect(screen.getByRole('link').getAttribute('href')).toBe('?motion=1');
});
it('loops the actual state transitions only when motion=1 is selected', () => {
  vi.useFakeTimers(); matchMedia(); history.replaceState(null, '', '/design/scene/?motion=1');
  const { container, unmount } = render(<SceneReview />);
  const state = () => container.querySelector('[data-review-state=done] [data-box-scene]')!;
  expect(state().getAttribute('data-state')).toBe('idle');
  expect(state().hasAttribute('data-frozen')).toBe(false);
  act(() => vi.advanceTimersByTime(1200)); expect(state().getAttribute('data-state')).toBe('over');
  act(() => vi.advanceTimersByTime(1200)); expect(state().getAttribute('data-state')).toBe('working');
  act(() => vi.advanceTimersByTime(1200)); expect(state().getAttribute('data-state')).toBe('done');
  act(() => vi.advanceTimersByTime(3600)); expect(state().getAttribute('data-state')).toBe('idle');
  unmount(); expect(vi.getTimerCount()).toBe(0);
});
it('keeps reduced motion frozen even with motion=1', () => {
  vi.useFakeTimers(); matchMedia(true); history.replaceState(null, '', '/design/scene/?motion=1');
  const { container } = render(<SceneReview />);
  act(() => vi.advanceTimersByTime(10000));
  expect(container.querySelector('[data-review-state=working] [data-box-scene]')!.getAttribute('data-frozen')).toBe('true');
  expect(vi.getTimerCount()).toBe(0);
});
