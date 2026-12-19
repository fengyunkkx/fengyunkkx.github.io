import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';
import MarkdownIt, { type PluginSimple } from 'markdown-it';
import footnote from 'markdown-it-footnote';
import { parse } from 'yaml';
import localImages from '../data/local-images.json';
import topics from '../data/post-topics.json';
import redirects from '../data/post-redirects.json';

const postTopics = new Map<string, string[]>(Object.entries(topics));

const imageCopies = new Map(Object.entries(localImages));

// The homepage and legacy /pageN/ links share the original ten-post boundaries.
export const storyBatchSize = 10;

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

export interface Post {
  title: string;
  titleId: string;
  subtitle: string;
  author: string;
  date: string;
  url: string;
  tags: string[];
  html: string;
  text: string;
  excerpt: string;
  headings: Heading[];
  readingTime: number;
  cover?: string;
  image?: string;
  source?: string;
  publication?: 'UNTAG' | '少数派';
  access?: '试读' | '摘要';
  membership?: { name: string; url: string };
}

// The original articles contain trusted HTML figures, captions and video embeds.
// The footnote typings import the CJS definitions of the same ESM plugin API.
const markdown = new MarkdownIt({ html: true, linkify: true }).use(footnote as unknown as PluginSimple);
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
// Keep the old fragment URLs (#fn:1 and #fnref:1) used by readers.
markdown.renderer.rules.footnote_anchor_name = (tokens, index) => ':' + (tokens[index].meta.id + 1);
markdown.renderer.rules.footnote_caption = (tokens, index) => String(tokens[index].meta.id + 1);
const compact = (value: string) => value.replace(/\s+/g, ' ').trim();

// Keep the GFM IDs in existing links, including Chinese text and repeated spaces.
function anchor(title: string) {
  return (
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '')
      .replace(/ /g, '-') || 'section'
  );
}

function render(source: string, title?: string) {
  const $ = load(markdown.render(source), {}, false);
  const headings: Heading[] = [];
  const titleId = title ? anchor(title) : 'title';
  const used = new Set([titleId]);

  // Early posts start by repeating the front matter title. Its anchor now
  // belongs to the article header, and all other headings stay in the body.
  const first = $.root().children().first();
  if (title && first.is('h1') && first.text().trim() === title) first.remove();
  $('h1').each((_, node) => {
    node.tagName = 'h2';
  });
  $('h2,h3,h4,h5,h6').each((_, node) => {
    const element = $(node);
    const text = element.text().trim();
    const base = element.attr('id') || anchor(text);
    let slug = base;
    for (let n = 1; used.has(slug); n++) slug = base + '-' + n;
    used.add(slug);
    element.attr('id', slug);
    headings.push({ depth: Number(node.tagName.slice(1)), slug, text });
  });

  // Repair old host-only URLs and the missing slash in the UNTAG link.
  $('a[href],source[src]').each((_, node) => {
    const key = node.tagName === 'a' ? 'href' : 'src';
    const url = $(node).attr(key)!;
    const href = url
      .replace(/^https?:\/\/(?:www\.)?ifoxfactory\.com(?:\/|$)/i, '/')
      .replace(/^https:\/utgd\.net/, 'https://utgd.net')
      .replace(/^(?:weibo|sspai)\.com(?:\/|$)/i, 'https://$&');
    $(node).attr(key, href);
  });
  // Apply the same local copies to raw HTML figures, Markdown images and the feed.
  $('img[src]').each((_, node) => {
    const copy = imageCopies.get(node.attribs.src);
    if (copy) $(node).attr({ src: copy.src, width: String(copy.width), height: String(copy.height) });
  });
  $('img').attr({ loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  $('video').attr('preload', 'metadata');

  // The archive stores captions as a standalone italic paragraph after a photo.
  $('img[src^="/img/in-post/sspai/"]').each((_, node) => {
    const photo = $(node);
    const caption = photo.next('p');
    const label = caption.children('em:only-child');
    if (label.length && caption.text() === label.text()) {
      photo.wrap('<figure class="archive-photo"></figure>');
      photo.after($('<figcaption>').append(label.contents()));
      caption.remove();
    }
    if (!photo.closest('a').length) {
      const description = photo.attr('alt') || photo.next('figcaption').text();
      photo.wrap(
        $('<a class="original-image">').attr({
          href: node.attribs.src,
          'aria-label': description ? '查看原图 · ' + description : '查看原图',
        }),
      );
    }
  });

  $('.footnotes').attr('role', 'doc-endnotes');
  $('.footnote-ref a').attr('role', 'doc-noteref');
  $('.footnote-backref').attr({ role: 'doc-backlink', 'aria-label': '返回正文' });

  const text = compact($.root().text());
  const intro =
    $('p')
      .toArray()
      .map((p) => compact($(p).text()))
      .find((p) => p.length > 12) || text;
  const chars = Array.from(intro);
  const excerpt = chars.length <= 100 ? intro : chars.slice(0, 100).join('').trimEnd() + '…';
  const words = text.match(/\p{Script=Han}|[a-zA-Z0-9]+/gu)?.length ?? 0;
  return {
    html: $.html(),
    headings,
    titleId,
    text,
    excerpt,
    image: $('img[src]').first().attr('src'),
    readingTime: Math.max(1, Math.ceil(words / 350)),
  };
}

export function renderMarkdown(source: string): string {
  return render(source).html;
}

function cover(image?: string): string | undefined {
  if (!image) return;
  if (/^https?:\/\//.test(image)) return image;
  const path = image.replace(/^\/+/, '');
  // Some of the original PNG references point to a JPEG or an absent file.
  for (const file of [path, path.replace(/\.png$/i, '.jpg')]) {
    if (existsSync(join('public', file))) return '/' + file;
  }
}

function parsePost(path: string, source: string): Post | undefined {
  const file = path.match(/\/\d{4}-\d{2}-\d{2}-(.+)\.md$/);
  const header = source.match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n/);
  if (!file || !header) throw new Error('Invalid post filename or front matter in ' + path);
  const meta = parse(header[1]);
  // Jekyll derives the public URL from the front matter date, not the
  // filename. Parse single-digit months without the machine timezone.
  const stamp = String(meta.date).match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d\d:\d\d:\d\d))?$/);
  if (!stamp || !meta.title || !Array.isArray(meta.tags)) {
    throw new Error('Invalid metadata in ' + path);
  }
  const [, year, month, day, time = '00:00:00'] = stamp;
  const date = new Date(
    year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0') + 'T' + time + 'Z',
  ).toISOString();
  const url = '/' + date.slice(0, 10).replaceAll('-', '/') + '/' + file[1] + '/';
  // Merge only reviewed editions. Different parts of a series often have similar titles.
  if (Object.hasOwn(redirects, url)) return;

  const membership = meta.preview_only
    ? { name: 'UNTAG Premium', url: meta.untag_source }
    : meta.preview
      ? { name: '少数派 Power+ 会员内容', url: meta.prime ?? meta.source }
      : undefined;

  // UNTAG exports include their own call to action. Keep it out of the excerpt and search.
  let markdownBody = source.slice(header[0].length);
  if (meta.preview_only) {
    markdownBody = markdownBody.replace(
      /\r?\n---\r?\n\s*> (?:以上为免费试读|本篇没有免费试读正文)。\[前往 UNTAG 阅读全文\]\(https:\/\/utgd\.net\/article\/\d+\/\)\s*$/,
      '',
    );
  }
  const body = render(markdownBody, meta.title);
  // A locally archived screenshot is useful for sharing, but isn't a cover.
  const headerImage = cover(meta['header-img']);
  return {
    ...body,
    title: meta.title,
    subtitle: meta.preview_only ? '' : (meta.subtitle ?? ''),
    author: meta.author ?? '沨沄极客',
    source: meta.source ?? meta.untag_source,
    publication: meta.untag_id ? 'UNTAG' : meta.sspai_id ? '少数派' : undefined,
    access: membership ? (meta.untag_id === 20425 ? '摘要' : '试读') : undefined,
    membership,
    date,
    url,
    tags: postTopics.get(file[1]) ?? meta.tags,
    cover: headerImage,
    image: headerImage ?? body.image,
  };
}

const files = import.meta.glob<string>('/_posts/*/*.md', { query: '?raw', import: 'default', eager: true });
export const posts: Post[] = Object.entries(files)
  .map(([file, source]) => parsePost(file, source))
  .filter((post): post is Post => post !== undefined)
  .sort((a, b) => b.date.localeCompare(a.date));
