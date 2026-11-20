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
  let pointer = '', returning = false;
  const clear = () => { clearTimeout(timer); };
  const open = (expanded: boolean) => {
    clear();
    const value = String(expanded);
    root.dataset.open = value;
    trigger.setAttribute('aria-expanded', value);
  };
  const click = (event: MouseEvent) => {
    if ((event.target as Element).closest('a')) open(false);
    else if ((event.target as Element).closest('button') && (!openOnHover || pointer === 'touch' || event.detail === 0)) open(root.dataset.open !== 'true');
    pointer = '';
  };
  const key = (event: KeyboardEvent) => {
    pointer = '';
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
    on('pointerenter', event => { if (event.pointerType !== 'touch') open(true); });
    on('pointerleave', () => {
      clear();
      timer = setTimeout(() => {
        const focused = document.activeElement;
        if (focused === trigger || !root.contains(focused)) open(false);
      }, 180);
    });
  }
  on('pointerdown', event => { pointer = event.pointerType; });
  on('focusin', () => { if (openOnHover && !returning && pointer !== 'touch') open(true); });
  on('focusout', event => { if (!root.contains(event.relatedTarget as Node | null)) open(false); });
  on('click', click);
  on('keydown', key);
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target as Node)) open(false); }, listener);
  return () => {
    clear();
    controller.abort();
    delete root.dataset.enhanced; delete root.dataset.open;
  };
}
