/** Progressive enhancement for build-time anchors. CSS handles hover/focus without JS. */
export function attachToolsMenu(root: HTMLElement) {
  const trigger = root.querySelector<HTMLButtonElement>('button')!;
  const links = [...root.querySelectorAll<HTMLAnchorElement>('a')];
  const openOnHover = root.hasAttribute('data-tools-menu');
  const controller = new AbortController();
  const listener = { signal: controller.signal };
  const on = <K extends keyof HTMLElementEventMap>(event: K, handler: (event: HTMLElementEventMap[K]) => void) => {
    root.addEventListener(event, handler, listener);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touch = false, returning = false;
  const open = (expanded: boolean) => {
    clearTimeout(timer);
    const value = String(expanded);
    root.dataset.open = value;
    trigger.setAttribute('aria-expanded', value);
  };
  const click = (event: MouseEvent) => {
    const target = event.target as Element;
    if (target.closest('a')) open(false);
    else if (trigger.contains(target) && (!openOnHover || touch || event.detail === 0)) open(root.dataset.open !== 'true');
    touch = false;
  };
  const key = (event: KeyboardEvent) => {
    touch = false;
    if (event.key === 'Escape') {
      event.preventDefault(); returning = true; open(false); trigger.focus(); returning = false;
    } else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); open(true);
      let index = links.indexOf(document.activeElement as HTMLAnchorElement);
      const backwards = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      if (index < 0 && backwards) index = 0;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1 : (index + (backwards ? -1 : 1) + links.length) % links.length;
      links[next]?.focus();
    }
  };
  root.dataset.enhanced = 'true'; open(false);
  if (openOnHover) {
    on('pointerdown', event => { touch = event.pointerType === 'touch'; });
    on('focusin', () => { if (!returning && !touch) open(true); });
    on('pointerenter', event => { if (event.pointerType !== 'touch') open(true); });
    on('pointerleave', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const focused = document.activeElement;
        if (focused === trigger || !root.contains(focused)) open(false);
      }, 180);
    });
  }
  on('focusout', event => { if (!root.contains(event.relatedTarget as Node | null)) open(false); });
  on('click', click);
  on('keydown', key);
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target as Node)) open(false); }, listener);
  return () => {
    clearTimeout(timer);
    controller.abort();
    delete root.dataset.enhanced; delete root.dataset.open;
  };
}
