// An article set in columns on the sheet and turned page by page, like the newspaper on the homepage.
// The text flows down the columns of `.flow`, which runs off to the right of the window; a page is as
// many columns as fit on the sheet, and turning slides the flow one page width to the left.
// Below `PAGED` (narrow or short windows) the article scrolls inside the sheet as before.

export const PAGED = '(min-width: 48rem) and (min-height: 30rem)';
/** A pause between wheel events, in milliseconds, that ends one swipe (as in src/lib/paper.ts). */
const GESTURE_GAP = 180;

const slideTime = (node: HTMLElement) => {
  const { transitionDuration, transitionDelay } = getComputedStyle(node);
  const ms = (value: string) =>
    Math.max(
      ...value.split(',').map((part) => parseFloat(part) * (part.trim().endsWith('ms') ? 1 : 1000)),
    );
  return ms(transitionDuration) + ms(transitionDelay);
};

/** True when the element can still scroll on its own in the wheel's direction. */
function scrolls(target: EventTarget | null, sideways: boolean, delta: number) {
  let node = target instanceof Element ? target : null;
  while (node && !node.classList.contains('flow')) {
    const style = getComputedStyle(node);
    const overflow = sideways ? style.overflowX : style.overflowY;
    if (/auto|scroll/.test(overflow)) {
      const [pos, size, view] = sideways
        ? [node.scrollLeft, node.scrollWidth, node.clientWidth]
        : [node.scrollTop, node.scrollHeight, node.clientHeight];
      if (size > view + 1 && (delta > 0 ? pos + view < size - 1 : pos > 0)) return true;
    }
    node = node.parentElement;
  }
  return false;
}

interface Parts {
  viewport: HTMLElement;
  flow: HTMLElement;
  end: HTMLElement;
  counter: HTMLElement;
  prev: HTMLButtonElement;
  next: HTMLButtonElement;
}

export class Folio {
  index = 0;
  count = 1;
  private stride = 1;
  private moving = false;
  private settle = 0;
  private media = matchMedia(PAGED);
  private size = '';
  private parts: Parts;
  private listeners: ((index: number) => void)[] = [];

  constructor(parts: Parts) {
    this.parts = parts;
    const { viewport, flow, prev, next } = parts;
    prev.addEventListener('click', () => this.turn(-1));
    next.addEventListener('click', () => this.turn(1));

    document.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1, PageDown: 1, PageUp: -1 }[event.key];
      if (!step || !this.active || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      if ((event.target as Element).closest?.('input, textarea, select, [contenteditable], dialog'))
        return;
      event.preventDefault();
      this.turn(step);
    });

    // One swipe or burst of wheel clicks turns one page, as on the homepage. The page doesn't scroll,
    // so a vertical wheel turns pages too, unless it is over a code block that still scrolls.
    let last = -Infinity;
    let armed = true;
    let sum = 0;
    viewport.addEventListener(
      'wheel',
      (event) => {
        if (!this.active) return;
        const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
        const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
        const delta = (sideways ? event.deltaX : event.deltaY) * scale;
        if (scrolls(event.target, sideways, delta)) return;
        event.preventDefault();
        if (event.timeStamp - last > GESTURE_GAP) {
          armed = true;
          sum = 0;
        }
        last = event.timeStamp;
        if (!armed || this.moving) return;
        if (Math.sign(delta) !== Math.sign(sum)) sum = 0;
        sum += delta;
        if (Math.abs(sum) > 40) {
          armed = false;
          sum = 0;
          this.turn(Math.sign(delta));
        }
      },
      { passive: false },
    );

    let start: { x: number; y: number } | null = null;
    viewport.addEventListener(
      'touchstart',
      (event) => {
        const touch = event.touches[0];
        start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      },
      { passive: true },
    );
    viewport.addEventListener(
      'touchend',
      (event) => {
        if (!start || !this.active) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        start = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) this.turn(dx < 0 ? 1 : -1);
      },
      { passive: true },
    );

    // Links within the article (headings, footnotes and their way back) open the page that holds
    // their target; the browser can't scroll there itself.
    document.addEventListener('click', (event) => {
      if (!this.active || event.defaultPrevented || event.button) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]');
      const target = link && this.target(link.hash);
      if (!target) return;
      event.preventDefault();
      history.pushState(null, '', link.hash);
      this.go(this.pageOf(target));
    });
    addEventListener('popstate', () => this.toHash(true));
    addEventListener('hashchange', () => this.toHash(true));

    // Keyboard focus on a link in another column brings its page into view.
    flow.addEventListener('focusin', (event) => {
      if (!this.active || this.moving) return;
      const page = this.pageOf(event.target as Element);
      if (page !== this.index) this.go(page, false);
    });

    // Set again when the sheet changes size, or a picture arrives with a different size than its
    // placeholder, keeping the paragraph at the top of the open page.
    new ResizeObserver(() => {
      const size = `${viewport.clientWidth}x${viewport.clientHeight}`;
      if (size !== this.size) this.relayout();
    }).observe(viewport);
    let pending = 0;
    flow.addEventListener(
      'load',
      () => {
        cancelAnimationFrame(pending);
        pending = requestAnimationFrame(() => this.relayout());
      },
      true,
    );
    this.media.addEventListener('change', () => this.relayout());
    // Fonts change the length of every line.
    document.fonts?.ready.then(() => this.relayout());
  }

  get active() {
    return this.media.matches && !matchMedia('print').matches;
  }

  onTurn(listener: (index: number) => void) {
    this.listeners.push(listener);
  }

  /** The element a `#hash` points to, if it is in the article. */
  target(hash: string) {
    if (!hash || hash === '#') return null;
    let id = hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {}
    const node = document.getElementById(id);
    return node && this.parts.flow.contains(node) ? node : null;
  }

  /** The page an element starts on. */
  pageOf(node: Element) {
    const box = node.getBoundingClientRect();
    const flow = this.parts.flow.getBoundingClientRect();
    return Math.max(0, Math.floor((box.left - flow.left + 2) / this.stride));
  }

  /** The first block that starts on the open page. */
  private anchor() {
    const blocks = this.parts.flow.querySelectorAll(
      '.opening-space, .prose > *, .reading-gate, .endnote, .siblings',
    );
    for (const block of blocks) if (this.pageOf(block) >= this.index) return block;
    return null;
  }

  relayout() {
    const { viewport, flow, end } = this.parts;
    this.size = `${viewport.clientWidth}x${viewport.clientHeight}`;
    if (!this.active) {
      flow.style.transform = '';
      this.count = 1;
      this.index = 0;
      this.notify();
      return;
    }
    const keep = this.size && this.stride > 1 ? this.anchor() : null;
    const gap = parseFloat(getComputedStyle(flow).columnGap) || 0;
    this.stride = flow.clientWidth + gap;
    this.count = this.pageOf(end) + 1;
    this.go(keep ? this.pageOf(keep) : this.index, false);
  }

  /** Open the page holding the URL's `#target`, if there is one. */
  toHash(animate = false) {
    const target = this.active && this.target(location.hash);
    if (target) this.go(this.pageOf(target), animate);
  }

  private turn(step: number) {
    if (this.moving) return;
    const target = this.index + step;
    if (target < 0 || target >= this.count) return;
    this.go(target);
  }

  go(target: number, animate = true) {
    const { flow, counter, prev, next } = this.parts;
    const index = Math.max(0, Math.min(this.count - 1, target));
    const turned = index !== this.index;
    this.index = index;
    if (!animate) flow.style.transition = 'none';
    flow.style.transform = `translateX(${-index * this.stride}px)`;
    if (!animate) {
      flow.getBoundingClientRect();
      flow.style.transition = '';
    }
    counter.textContent = `第 ${index + 1} / ${this.count} 版`;
    prev.disabled = index === 0;
    next.disabled = index >= this.count - 1;
    const duration = turned && animate ? slideTime(flow) : 0;
    clearTimeout(this.settle);
    this.moving = duration > 0;
    if (this.moving) this.settle = window.setTimeout(() => (this.moving = false), duration + 80);
    this.preload();
    this.notify();
  }

  private notify() {
    this.listeners.forEach((listener) => listener(this.index));
  }

  // Fetch the pictures of the open page and the next two, so turning never waits for them.
  private preload() {
    this.parts.flow.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((img) => {
      if (this.pageOf(img) <= this.index + 2) img.loading = 'eager';
    });
  }
}
