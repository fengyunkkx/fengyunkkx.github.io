// Newspaper view, adapted from the Paper view of the Niltavi FreshRSS theme (MIT).
// The stories are set page by page on a 24-column grid, filled lane by lane with an 8px row unit.
// Each page opens with a lead story that alternates between the left, the right and a banner across the top.
// Pages are set on demand, so a long feed only measures the stories that are about to be shown.

const GRID = 24;
const ROW = 8;
const LOOKAHEAD = 6;
/** Stories measured together, in one layout, when a page needs a story not measured yet. */
const BATCH = 40;

const lanesFor = (width: number) => (width < 560 ? 1 : width < 860 ? 2 : width < 1240 ? 3 : 4);
/** Pages set ahead of the open one. */
const PRELOAD = 2;
/** A pause between wheel events, in milliseconds, that ends one swipe. */
const GESTURE_GAP = 180;

/** The length of the page slide in milliseconds, 0 when motion is reduced. */
const slideTime = (track: HTMLElement) => {
  const { transitionDuration, transitionDelay } = getComputedStyle(track);
  const ms = (value: string) =>
    Math.max(
      ...value.split(',').map((part) => parseFloat(part) * (part.trim().endsWith('ms') ? 1 : 1000)),
    );
  return ms(transitionDuration) + ms(transitionDelay);
};

// Safari has no idle callbacks; a short timeout stands in for them.
const idle = typeof requestIdleCallback === 'function';
const whenIdle = (task: () => void): number =>
  idle ? requestIdleCallback(task, { timeout: 300 }) : window.setTimeout(task, 50);
const cancelIdle = (handle: number) => (idle ? cancelIdleCallback(handle) : clearTimeout(handle));

interface Story {
  entry: HTMLElement;
  id: string;
  href: string;
  title: string;
  excerpt: string;
  date: string;
  access: Element | null;
  tags: HTMLAnchorElement[];
  art: Element | null;
  photo: boolean;
}

interface Geometry {
  width: number;
  height: number;
  lanes: number;
  unit: number;
  laneWidth: number;
  rows: number;
}

interface Plan {
  story: Story;
  w: number;
  /** Rows with the picture, without it, and with only the headline. */
  rows: number;
  plain: number;
  min: number;
  head: number;
  art?: boolean;
  body?: boolean;
  cut?: boolean;
  x?: number;
  lead?: boolean;
  banner?: boolean;
}

interface Placed extends Plan {
  /** Rows the story needs as planned, before it is fitted to the page. */
  full: number;
  x: number;
  y: number;
}

interface BlockOptions {
  w: number;
  lead?: boolean;
  banner?: boolean;
  body?: boolean;
  art?: boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

let copies = 0;

// The illustrations reference their own <defs>, so every copy gets fresh ids.
function cloneArt(art: Element) {
  const copy = art.cloneNode(true) as Element;
  const suffix = '-p' + copies++;
  copy.querySelectorAll('[id]').forEach((node) => (node.id += suffix));
  copy.querySelectorAll('use').forEach((use) => {
    const href = use.getAttribute('href');
    if (href?.startsWith('#')) use.setAttribute('href', href + suffix);
  });
  return copy;
}

function readStory(entry: HTMLElement): Story {
  const link = entry.querySelector<HTMLAnchorElement>('.story-link')!;
  const art = entry.querySelector('.preview > *');
  return {
    entry,
    id: link.getAttribute('href')!,
    href: link.href,
    title: link.innerHTML,
    excerpt: entry.querySelector('.story p')?.textContent?.trim() ?? '',
    date: entry.querySelector('time')?.getAttribute('datetime')?.replaceAll('-', '.') ?? '',
    access: entry.querySelector('.access-label'),
    tags: Array.from(entry.querySelectorAll<HTMLAnchorElement>('.meta a')),
    art,
    photo: art?.tagName === 'IMG',
  };
}

export class Paper {
  private root: HTMLElement;
  private viewport: HTMLElement;
  private track: HTMLElement;
  private measurer: HTMLElement;
  private counter: HTMLElement;
  private prev: HTMLButtonElement;
  private next: HTMLButtonElement;
  private name: string;
  private logo: Element | null;
  /** The top bar's site links, copied onto every page. */
  private links: HTMLElement | null;
  private stories = new Map<HTMLElement, Story>();
  /** Story sizes at the current page size; cleared when the stories are set again. */
  private plans = new Map<Story, Plan>();
  private queue: Story[] = [];
  private pages: HTMLElement[] = [];
  private index = 0;
  private geometry: Geometry | null = null;
  private entries: HTMLElement[] = [];
  private size = '';
  /** True while the track slides to the open page; turns wait until it settles. */
  private moving = false;
  private settle = 0;
  private preloading = 0;
  private quieting = 0;
  /** When the last wheel event arrived; preloading waits for the wheel to go quiet. */
  private wheeled = -Infinity;
  private onTurn: (first: string) => void;

  constructor(root: HTMLElement, onTurn: (first: string) => void) {
    this.root = root;
    this.onTurn = onTurn;
    this.viewport = root.querySelector('.paper-viewport')!;
    this.track = root.querySelector('.paper-track')!;
    this.measurer = root.querySelector('.paper-measure')!;
    this.counter = root.querySelector('.paper-counter')!;
    this.prev = root.querySelector('[data-turn="-1"]')!;
    this.next = root.querySelector('[data-turn="1"]')!;
    this.name = root.dataset.name ?? '';
    this.logo = root.querySelector<HTMLTemplateElement>('.paper-logo')?.content.firstElementChild ?? null;
    this.links = document.getElementById('navigation');

    this.prev.addEventListener('click', () => this.turn(-1));
    this.next.addEventListener('click', () => this.turn(1));
    this.track.addEventListener('transitionend', (event) => {
      if (event.target === this.track) this.settled();
    });

    // Arrow keys turn pages while the paper fills most of the window, unless a field has focus.
    document.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step || !this.active || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      if ((event.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
      const box = this.viewport.getBoundingClientRect();
      if (box.bottom < innerHeight * 0.4 || box.top > innerHeight * 0.6) return;
      event.preventDefault();
      this.turn(step);
    });

    // A swipe or a burst of wheel clicks turns one page. Wheel events that follow each other closely,
    // including a trackpad's momentum after the fingers lift, belong to the same gesture, so a long or
    // hard swipe never runs on to the page after next. A pause starts a new gesture.
    let last = -Infinity;
    let armed = true;
    let sum = 0;
    this.viewport.addEventListener(
      'wheel',
      (event) => {
        // While the paper fills the window the page doesn't scroll, so a vertical wheel turns pages too.
        const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
        if (!sideways && !this.fills) return;
        event.preventDefault();
        if (event.timeStamp - last > GESTURE_GAP) {
          armed = true;
          sum = 0;
        }
        last = event.timeStamp;
        this.wheeled = performance.now();
        if (!armed || this.moving) return;
        const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
        const delta = (sideways ? event.deltaX : event.deltaY) * scale;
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
    this.viewport.addEventListener(
      'touchstart',
      (event) => {
        const touch = event.touches[0];
        start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      },
      { passive: true },
    );
    this.viewport.addEventListener(
      'touchend',
      (event) => {
        if (!start) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        start = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) this.turn(dx < 0 ? 1 : -1);
      },
      { passive: true },
    );

    // Set everything again when the paper changes size, keeping the story at the top of the open page.
    addEventListener('resize', () => this.fit());
    new ResizeObserver(() => {
      const size = `${this.viewport.clientWidth}x${this.viewport.clientHeight}`;
      if (!this.active || size === this.size) return;
      this.size = size;
      this.show(this.entries, this.first);
    }).observe(this.viewport);
  }

  /** True when the page is locked to the window and the paper takes the rest of it. */
  get fills() {
    return getComputedStyle(document.documentElement).overflowY === 'hidden';
  }

  // The paper runs from where it starts to the foot of the window.
  private fit() {
    if (!this.active) return;
    if (this.fills) scrollTo(0, 0);
    // Set on the page so the top bar, laid over the paper on wide windows, can line up with it.
    document.documentElement.style.setProperty(
      '--paper-top',
      Math.round(this.root.getBoundingClientRect().top + scrollY) + 'px',
    );
    // On narrow windows the search and theme buttons stay over the masthead; it leaves them room.
    const tools = document.querySelector<HTMLElement>('.mast .tools');
    if (tools) this.root.style.setProperty('--tools-w', tools.offsetWidth + 'px');
  }

  get active() {
    return this.root.offsetParent !== null;
  }

  /** The story at the top of the open page. */
  get first() {
    return this.pages[this.index]?.dataset.first ?? '';
  }

  /** Lay out these stories and open the page that holds `at` (a story URL), or the first page. */
  show(entries: HTMLElement[], at = '') {
    this.entries = entries;
    if (!this.active) return;
    this.fit();
    this.size = `${this.viewport.clientWidth}x${this.viewport.clientHeight}`;
    this.geometry = this.measureGeometry();
    this.queue = entries.map((entry) => {
      if (!this.stories.has(entry)) this.stories.set(entry, readStory(entry));
      return this.stories.get(entry)!;
    });
    this.plans.clear();
    this.pages = [];
    this.track.replaceChildren();
    this.settled();
    let target = 0;
    if (at && this.queue.some((story) => story.id === at)) {
      const holds = (page: HTMLElement) => page.dataset.ids!.split(' ').includes(at);
      while (!this.pages.some(holds) && this.queue.length) this.ensure(this.pages.length);
      target = Math.max(0, this.pages.findIndex(holds));
    }
    this.track.style.transition = 'none';
    this.go(target, false);
    this.track.getBoundingClientRect();
    this.track.style.transition = '';
    this.onTurn(this.first);
  }

  /** Turn one page forward or back, unless the paper is still sliding to the open page. */
  private turn(step: number) {
    if (this.moving) return;
    const target = this.index + step;
    // The next page is normally set already; set it now if the reader got there first.
    this.ensure(target);
    if (target < 0 || target >= this.pages.length) return;
    this.go(target);
  }

  go(target: number, notify = true) {
    this.ensure(target);
    const index = Math.max(0, Math.min(this.pages.length - 1, target));
    const turned = index !== this.index;
    this.index = index;
    this.track.style.transform = `translateX(${-100 * this.index}%)`;
    this.pages.forEach((page, i) => page.toggleAttribute('inert', i !== this.index));
    this.counter.textContent = this.pages.length ? `第 ${this.index + 1} 版` : '';
    this.prev.disabled = this.index === 0;
    this.next.disabled = this.index >= this.pages.length - 1 && !this.queue.length;
    // Hold further turns until the slide ends, so the reader sees every page go by.
    const duration = turned && notify ? slideTime(this.track) : 0;
    clearTimeout(this.settle);
    this.moving = duration > 0;
    if (this.moving) this.settle = window.setTimeout(() => this.settled(), duration + 80);
    else this.preload();
    if (notify) this.onTurn(this.first);
  }

  private settled() {
    clearTimeout(this.settle);
    this.moving = false;
    this.preload();
  }

  // Set the next two pages and fetch their pictures while the reader looks at this one, a page at a
  // time when the browser is idle, so turning never waits for layout or images.
  private preload() {
    cancelIdle(this.preloading);
    clearTimeout(this.quieting);
    const step = () => {
      if (this.moving || !this.active) return;
      // Laying out a page blocks for a moment; doing it mid-swipe would stall the swipe's momentum.
      const quiet = GESTURE_GAP - (performance.now() - this.wheeled);
      if (quiet > 0) {
        this.quieting = window.setTimeout(() => (this.preloading = whenIdle(step)), quiet + 20);
        return;
      }
      const want = this.index + PRELOAD;
      if (this.pages.length <= want && this.queue.length) {
        this.ensure(this.pages.length);
        this.next.disabled = this.index >= this.pages.length - 1 && !this.queue.length;
        this.preloading = whenIdle(step);
        return;
      }
      for (const page of this.pages.slice(this.index, want + 1))
        page
          .querySelectorAll('img[loading="lazy"]')
          .forEach((img) => img.setAttribute('loading', 'eager'));
    };
    this.preloading = whenIdle(step);
  }

  /** Set pages until page `n` exists or the stories run out. */
  private ensure(n: number) {
    while (this.pages.length <= n && this.queue.length) {
      const page = this.pack(this.pages.length + 1);
      this.pages.push(page);
      this.track.append(page);
    }
  }

  private page(number: number) {
    const section = el('section', 'paper-page');
    section.setAttribute('aria-label', `第 ${number} 版`);
    const mast = el('header', 'paper-mast');
    const name = el('span', 'paper-mast-name', this.name);
    if (this.logo) name.prepend(this.logo.cloneNode(true));
    mast.append(name);
    // The site links are printed on every page, so they turn with it instead of staying put.
    if (this.links) {
      const nav = el('nav', 'paper-mast-nav');
      nav.setAttribute('aria-label', this.links.getAttribute('aria-label') ?? '');
      nav.append(...Array.from(this.links.children, (link) => link.cloneNode(true)));
      mast.append(nav);
    }
    mast.append(el('span', 'paper-mast-date'), el('span', 'paper-mast-no', `第 ${number} 版`));
    section.append(mast);
    return section;
  }

  // The grid size is read from an empty page, so padding and masthead are accounted for.
  private measureGeometry(): Geometry {
    const probe = this.page(1);
    const grid = el('div', 'paper-grid');
    probe.append(grid);
    this.track.append(probe);
    const width = grid.clientWidth;
    const height = grid.clientHeight;
    probe.remove();
    this.root.style.setProperty('--paper-grid-h', height + 'px');
    // Short pages get a smaller lead picture, leaving room for more stories.
    this.root.toggleAttribute('data-short', height < 600);
    const lanes = lanesFor(width);
    return {
      width,
      height,
      lanes,
      unit: GRID / lanes,
      laneWidth: width / lanes,
      rows: Math.floor(height / ROW),
    };
  }

  // Every reading of a size makes the browser lay out the page again, so blocks are measured in
  // batches: all of them go in, all heights are read in one layout, then they come out.
  private measure(nodes: HTMLElement[], width: number) {
    nodes.forEach((node) => (node.style.width = width + 'px'));
    this.measurer.append(...nodes);
    const heights = nodes.map((node) => Math.ceil(node.getBoundingClientRect().height / ROW));
    this.measurer.replaceChildren();
    nodes.forEach((node) => (node.style.width = ''));
    return heights;
  }

  private block(
    story: Story,
    { w, lead, banner, body = true, art = !!lead || story.photo }: BlockOptions,
  ) {
    const item = el('article', 'paper-item');
    item.classList.toggle('paper-lead', !!lead);
    item.classList.toggle('paper-banner', !!banner);
    const line = el('div', 'paper-line');
    const time = el('time', '', story.date);
    time.dateTime = story.date.replaceAll('.', '-');
    line.append(time);
    if (story.access) line.append(story.access.cloneNode(true));
    const heading = el('h3', 'paper-title');
    const link = el('a');
    link.href = story.href;
    link.innerHTML = story.title;
    heading.append(link);
    item.append(line, heading);
    if (story.art && art) {
      const frame = el('div', 'paper-art');
      frame.append(cloneArt(story.art));
      item.append(frame);
    }
    if (body && story.excerpt) item.append(el('p', 'paper-body', story.excerpt));
    if (story.tags.length) {
      const tags = el('div', 'paper-tags');
      tags.append(...story.tags.slice(0, 3).map((tag) => tag.cloneNode(true)));
      item.append(tags);
    }
    return item;
  }

  /** Size these stories as single-lane blocks, all in one layout. */
  private plan(stories: Story[], g: Geometry) {
    const nodes = stories.flatMap((story) => [
      this.block(story, { w: 1, art: false }),
      this.block(story, { w: 1, art: false, body: false }),
      ...(story.photo ? [this.block(story, { w: 1 })] : []),
    ]);
    const heights = this.measure(nodes, g.laneWidth);
    let i = 0;
    for (const story of stories) {
      const plain = heights[i++];
      const head = heights[i++];
      const rows = story.photo ? heights[i++] : plain;
      this.plans.set(story, {
        story,
        w: 1,
        rows,
        plain,
        min: Math.min(plain, head),
        head,
        art: story.photo,
      });
    }
  }

  // Pages take turns: lead on the left, lead on the right, lead across the top.
  private leadPlan(story: Story, g: Geometry, variant: number): Plan {
    const banner = variant === 2 && g.lanes >= 3;
    const w = banner ? g.lanes : g.lanes >= 3 ? 2 : g.lanes;
    const width = g.laneWidth * w;
    const [rows, head] = this.measure(
      [
        this.block(story, { w, lead: true, banner }),
        this.block(story, { w, lead: true, banner, body: false }),
      ],
      width,
    );
    // On a short or single-column page the lead leaves more room, so the page still holds several stories.
    const share = banner ? 0.55 : g.lanes === 1 || g.height < 600 ? 0.6 : 0.75;
    const cap = Math.max(Math.floor(g.rows * share), head);
    const x = variant === 1 && !banner ? g.lanes - w : 0;
    // A lead too tall for its share of the page trims its excerpt, or drops it rather than show a sliver.
    const cut = rows > cap;
    return {
      story,
      w,
      x,
      lead: true,
      banner,
      art: true,
      rows: Math.min(rows, cap),
      plain: rows,
      min: rows,
      head,
      cut,
      body: !cut || cap - head >= 7,
    };
  }

  private pack(number: number) {
    const g = this.geometry!;
    const sky = new Array<number>(g.lanes).fill(0);
    const placed: Placed[] = [];
    const rest = this.queue;

    {
      const lead = this.leadPlan(rest.shift()!, g, (number - 1) % 3);
      placed.push({ ...lead, full: lead.rows, x: lead.x!, y: 0 });
      for (let x = lead.x!; x < lead.x! + lead.w; x++) sky[x] = lead.rows;
    }

    // A plan is copied, since placing a story changes it.
    const planFor = (k: number) => {
      if (!this.plans.has(rest[k]))
        this.plan(
          rest.slice(k, k + BATCH).filter((story) => !this.plans.has(story)),
          g,
        );
      return { ...this.plans.get(rest[k])! };
    };

    for (;;) {
      let done = true;
      for (let k = 0; k < Math.min(LOOKAHEAD, rest.length); k++) {
        const entry = planFor(k);
        let best: { x: number; y: number } | null = null;
        for (let x = 0; x + entry.w <= g.lanes; x++) {
          const y = Math.max(...sky.slice(x, x + entry.w));
          if (!best || y < best.y) best = { x, y };
        }
        // A story drops its picture, then its excerpt, to fill the space at the foot of a page.
        const room = g.rows - best!.y;
        let fit: Partial<Plan> = { rows: entry.rows };
        if (entry.rows > room) {
          if (entry.plain <= room) fit = { rows: entry.plain, art: false };
          // Under two lines of excerpt would only show a sliver, so the headline stands alone.
          else if (entry.min <= room)
            fit = { rows: room, art: false, cut: true, body: room - entry.head >= 7 };
          else if (placed.length === 0) fit = { rows: room, art: false, cut: true };
          else continue;
        }
        const rows = fit.rows!;
        placed.push({ ...entry, ...fit, rows, full: entry.rows, x: best!.x, y: best!.y });
        for (let x = best!.x; x < best!.x + entry.w; x++) sky[x] = best!.y + rows;
        rest.splice(k, 1);
        done = false;
        break;
      }
      if (done || !rest.length) break;
    }

    const overlaps = (p: Placed, x: number, y: number, rows: number) =>
      placed.some((q) => q !== p && q.x <= x && x < q.x + q.w && q.y < y + rows && y < q.y + q.rows);
    // Each block grows down to the block below it, or to the foot of the page.
    const grow = () =>
      placed.forEach((p) => {
        let limit = g.rows;
        placed.forEach((q) => {
          if (q !== p && q.x < p.x + p.w && p.x < q.x + q.w && q.y >= p.y + p.rows)
            limit = Math.min(limit, q.y);
        });
        p.rows = limit - p.y;
      });
    grow();
    // Then it widens into empty lanes beside it, so no column is left blank under a lead.
    placed.forEach((p) => {
      if (p.lead) return;
      while (p.x + p.w < g.lanes && !overlaps(p, p.x + p.w, p.y, p.rows)) p.w++;
      while (p.x > 0 && !overlaps(p, p.x - 1, p.y, p.rows)) [p.x, p.w] = [p.x - 1, p.w + 1];
    });
    grow();
    placed.forEach((p) => {
      // A block that grew enough gets back what it gave up to fit.
      if (p.rows >= p.plain) [p.cut, p.body] = [false, true];
      else if (p.cut) p.body = p.rows - p.head >= 7;
      if (p.story.photo && p.rows >= p.full) p.art = true;
    });

    // Keep the stories in date order for keyboards and screen readers; the grid places them.
    placed.sort((a, b) => b.story.date.localeCompare(a.story.date));

    const section = this.page(number);
    const grid = el('div', 'paper-grid');
    grid.style.gridTemplateRows = `repeat(${g.rows}, ${ROW}px)`;
    placed.forEach((p) => {
      const item = this.block(p.story, {
        w: p.w,
        lead: p.lead,
        banner: p.banner,
        art: p.art,
        body: p.body !== false,
      });
      item.classList.toggle('paper-cut', !!p.cut);
      item.style.gridColumn = `${p.x * g.unit + 1} / span ${p.w * g.unit}`;
      item.style.gridRow = `${p.y + 1} / span ${p.rows}`;
      item.classList.toggle('paper-left', p.x === 0);
      item.classList.toggle('paper-top', p.y === 0);
      item.classList.toggle('paper-right', p.x + p.w === g.lanes);
      grid.append(item);
    });
    section.append(grid);

    const dates = placed.map((p) => p.story.date).sort();
    const span = dates[0] === dates.at(-1) ? dates[0] : `${dates[0]} – ${dates.at(-1)}`;
    section.querySelector('.paper-mast-date')!.textContent = span;
    section.dataset.first = placed[0]?.story.id ?? '';
    section.dataset.ids = placed.map((p) => p.story.id).join(' ');
    return section;
  }
}
