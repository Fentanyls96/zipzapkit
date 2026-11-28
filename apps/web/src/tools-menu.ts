// Kept small: this module is part of the start-up script that every page runs (check-build caps its size).
const all = <T extends Element = HTMLElement>(scope: ParentNode, selector: string) => [...scope.querySelectorAll<T>(selector)];
type Details = HTMLDetailsElement;

/**
 * Typing lists the matching actions: a kind that matches only by its own name or line keeps all its actions.
 * Disclosures open while a search is shown. With no search, phones get the accordion (first kind open) and wider
 * screens every kind's actions; "All N" stays closed on the home page and open in the menu (`more`).
 */
export function attachDirectorySearch(input: HTMLInputElement, scope: ParentNode, more = false) {
  const empty = scope.querySelector<HTMLElement>('[data-search-empty]');
  const fold = () => input.value || all<Details>(scope, 'details').forEach((details, index) => {
    details.open = details.matches('.directory-more') ? more : !window.matchMedia?.('(max-width: 640px)').matches || !index;
  });
  fold();
  input.addEventListener('input', () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean), has = (node: Element | null) => words.every(word => node?.textContent?.toLowerCase().includes(word));
    let shown = 0;
    for (const kind of all(scope, '.directory-tool')) {
      const items = all(kind, '.directory-presets li'), hits = items.map(has), some = hits.includes(true), whole = has(kind.querySelector('.pane-head') ?? kind);
      items.forEach((item, index) => { item.hidden = some ? !hits[index] : !whole; });
      if (!(kind.hidden = !some && !whole)) shown++;
    }
    if (words.length) all<Details>(scope, 'details').forEach(details => { details.open = true; }); else fold();
    if (empty) empty.hidden = shown > 0;
  });
}

/** Progressive enhancement for build-time anchors. CSS handles hover/focus without JS. */
export function attachToolsMenu(root: HTMLElement) {
  const trigger = root.querySelector<HTMLButtonElement>('button')!;
  const links = all<HTMLAnchorElement>(root, 'a'), kinds = all(root, '.directory-tool');
  const openOnHover = root.hasAttribute('data-tools-menu');
  const controller = new AbortController();
  const listener = { signal: controller.signal };
  const on = <K extends keyof HTMLElementEventMap>(event: K, handler: (event: HTMLElementEventMap[K]) => void) => {
    root.addEventListener(event, handler, listener);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touch = false, returning = false;
  // The chosen kind's actions fill the right pane on wider screens. Until one is chosen, CSS shows the current
  // page's kind, or the first.
  const kindOf = (node: EventTarget | null | undefined) => (node as Element | null)?.closest<HTMLElement>('.directory-tool');
  const choose = (kind?: HTMLElement | null) => { if (kind) kinds.forEach(item => item.toggleAttribute('data-active', item === kind)); };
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
    } else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) && !(/^(?!Arrow[DU])/.test(event.key) && (event.target as Element).matches('input'))) {
      // In the search field only Down and Up leave the field; the other keys move the caret.
      event.preventDefault(); open(true);
      // Links hidden by a search or inside a closed disclosure are skipped.
      const available = links.filter(link => !link.closest('[hidden], details:not([open])'));
      let index = available.indexOf(document.activeElement as HTMLAnchorElement);
      const backwards = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      if (index < 0 && backwards) index = 0;
      const next = available[event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : (index + (backwards ? -1 : 1) + available.length) % available.length];
      // Show the link before moving to it: its kind becomes the chosen one.
      choose(kindOf(next));
      next?.focus();
    }
  };
  root.dataset.enhanced = 'true'; open(false);
  if (openOnHover) {
    on('pointerdown', event => { touch = event.pointerType === 'touch'; });
    on('focusin', event => { choose(kindOf(event.target)); if (!returning && !touch) open(true); });
    // Pointing at a kind's row chooses it; moving across its actions pane does not.
    on('pointerover', event => { if (!(event.target as Element).closest('.tool-actions')) choose(kindOf(event.target)); });
    on('pointerenter', event => { if (event.pointerType !== 'touch') open(true); });
    on('pointerleave', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const focused = document.activeElement;
        if (focused === trigger || !root.contains(focused)) open(false);
      }, 180);
    });
    const search = root.querySelector('input');
    if (search) attachDirectorySearch(search, root, true);
    // After a search filters the kinds, the first one left is shown.
    on('input', () => choose(kinds.find(kind => !kind.hidden)));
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
