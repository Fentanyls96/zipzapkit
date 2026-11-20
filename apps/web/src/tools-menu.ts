/** Progressive enhancement for build-time anchors. CSS handles hover/focus without JS. */
export function attachToolsMenu(root: HTMLElement, { openOnHover = true } = {}) {
  const trigger = root.querySelector<HTMLButtonElement>('button')!;
  const links = [...root.querySelectorAll<HTMLAnchorElement>('a')];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pointer = '', returning = false;
  const clear = () => { clearTimeout(timer); };
  const open = (value: boolean) => { clear(); root.dataset.open = String(value); trigger.setAttribute('aria-expanded', String(value)); };
  const leave = () => { clear(); timer = setTimeout(() => { if (!root.contains(document.activeElement) || document.activeElement === trigger) open(false); }, 180); };
  const enter = (event: PointerEvent) => { if (openOnHover && event.pointerType !== 'touch') open(true); };
  const down = (event: PointerEvent) => { pointer = event.pointerType; };
  const focus = () => { if (openOnHover && !returning && pointer !== 'touch') open(true); };
  const blur = (event: FocusEvent) => { if (!root.contains(event.relatedTarget as Node | null)) open(false); };
  const click = (event: MouseEvent) => {
    if ((event.target as Element).closest('a')) open(false);
    else if ((event.target as Element).closest('button') && (!openOnHover || pointer === 'touch' || event.detail === 0)) open(root.dataset.open !== 'true');
    pointer = '';
  };
  const outside = (event: PointerEvent) => { if (!root.contains(event.target as Node)) open(false); };
  const key = (event: KeyboardEvent) => {
    pointer = '';
    if (event.key === 'Escape') {
      event.preventDefault(); returning = true; open(false); trigger.focus(); returning = false;
    } else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); open(true);
      const index = links.indexOf(document.activeElement as HTMLAnchorElement);
      const backwards = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1 : index < 0 ? backwards ? links.length - 1 : 0 : (index + (backwards ? -1 : 1) + links.length) % links.length;
      links[next]?.focus();
    }
  };
  root.dataset.enhanced = 'true'; open(false);
  if (openOnHover) { root.addEventListener('pointerenter', enter); root.addEventListener('pointerleave', leave); }
  root.addEventListener('pointerdown', down); root.addEventListener('focusin', focus); root.addEventListener('focusout', blur);
  root.addEventListener('click', click); root.addEventListener('keydown', key); document.addEventListener('pointerdown', outside);
  return () => {
    clear(); root.removeEventListener('pointerenter', enter); root.removeEventListener('pointerleave', leave);
    root.removeEventListener('pointerdown', down); root.removeEventListener('focusin', focus); root.removeEventListener('focusout', blur);
    root.removeEventListener('click', click); root.removeEventListener('keydown', key); document.removeEventListener('pointerdown', outside);
    delete root.dataset.enhanced; delete root.dataset.open;
  };
}
