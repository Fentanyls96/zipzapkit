import { useEffect, useRef, useState } from 'react';
import { resolveContent } from '@repo/core';
import { manifest as bank } from '@repo/bank-pdf-to-excel/manifest';
import { manifest as images } from '@repo/image-convert/manifest';
import WorkspaceStrip from '../../../../packages/tools/image-convert/src/ui/WorkspaceStrip';
import FileBox from './FileBox';
import BoxScene, { type KitState } from './BoxScene';
import { sceneGeometry, type SceneGeometry } from '../scene-geometry';
import { useCopy } from '../locale-copy';

export const reviewStates: KitState[] = ['idle', 'over', 'working', 'done', 'error'];
export function reviewTransition(state: KitState): KitState[] {
  return state === 'idle' ? ['idle'] : state === 'over' ? ['idle', 'over', 'over', 'idle']
    : ['idle', 'over', 'working', state, state, 'idle'];
}
function Scene({ state, g, frame, motion }: { state: KitState; g: SceneGeometry; frame: number; motion: boolean }) {
  const input = useRef<HTMLInputElement>(null), content = resolveContent(bank, useCopy().locale);
  const frames = reviewTransition(state), current = motion ? frames[frame % frames.length]! : state;
  return <FileBox state={current} idle={content.ui.bubbleIdle!} hint={content.ui.dropHint} disabled={current === 'working'} inputRef={input} accept="application/pdf" geometry={g} frozen={!motion} onFiles={()=>{}} onOver={()=>{}}>
    <button className="secondary" disabled={current === 'working'}>{content.sampleLabels[bank.samples[0]!.id]}</button>
  </FileBox>;
}
export default function SceneReview() {
  const {messages:m, locale} = useCopy();
  const [motion, setMotion] = useState(false), [frame, setFrame] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMotion(new URLSearchParams(location.search).get('motion') === '1' && !reduce.matches);
    update(); reduce.addEventListener('change', update);
    return () => reduce.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!motion) return;
    const timer = window.setInterval(() => { if (!document.hidden) setFrame(previous => previous + 1); }, 1200);
    return () => window.clearInterval(timer);
  }, [motion]);
  const ui = resolveContent(images, locale).ui;
  return <div className="scene-review" data-motion={motion}>
    <a className="button secondary" href={motion ? '?' : '?motion=1'}>{motion ? m.sceneReview.pause : m.sceneReview.play}</a>
    <p className="muted" hidden={motion}>{m.sceneReview.frozen}</p>
    {Object.entries(sceneGeometry).reverse().map(([layout, g]) => <section key={layout} aria-label={m.sceneReview[layout as 'desktop' | 'phone']}>
      <h2>{m.sceneReview[layout as 'desktop' | 'phone']}</h2>
      <div className="scene-review-row">{reviewStates.map(state => <article className={`scene-review-cell review-${layout}`} key={state} data-review-state={state}>
        <h3>{m.sceneReview.states[state]}</h3><div className="scene-review-viewport"><Scene state={state} g={g} frame={frame} motion={motion} /></div>
      </article>)}<article className={`scene-review-cell review-${layout}`}><h3>{m.sceneReview.compact}</h3><div className="scene-review-viewport">
        <WorkspaceStrip scene={<BoxScene state={motion ? reviewTransition('done')[frame % 6]! : 'done'} compact frozen={!motion} />} headline={ui.inBoxOne!.replace('{n}', '1')} reset={ui.reset} onReset={()=>{}} />
      </div></article></div>
    </section>)}
  </div>;
}
