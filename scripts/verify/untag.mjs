// Run after the Astro build. Only reads the site and build output.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';
import { parse } from 'yaml';
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const dist = path => read(join('dist', path));
const md = new MarkdownIt({ html: true, linkify: true }).use(footnote);
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
md.renderer.rules.footnote_caption = (tokens, i) => String(tokens[i].meta.id + 1);
const text = el => el.text().replace(/\s+/g, ' ').trim();
const entries = JSON.parse(dist('search.json'));
const search = new Map(entries.map(item => [item.url, item]));
const feed = load(dist('feed.xml'), { xml: true });
const rss = new Map(feed('item').toArray().map(el => [
  new URL(feed(el).children('link').text()).pathname,
  load(feed(el).children('description').text(), {}, false),
]));
assert.deepEqual([...rss.keys()], entries.slice(0, 10).map(item => item.url));
const topics = load(dist('tags/index.html'));
const ids = new Set();
const media = new Set();
const counts = { full: 0, preview: 0, summary: 0, images: 0, videos: 0, rss: 0, rssPaid: 0 };

for (const file of readdirSync('_posts', { recursive: true }).map(path => path.replaceAll('\\', '/'))
  .filter(path => /(^|\/)\d{4}-\d\d-\d\d-untag-\d+\.md$/.test(path))) {
  const [, header, body] = read(join('_posts', file)).match(/^---\n([\s\S]+?)\n---\n([\s\S]+)$/);
  const { title, date, untag_id: id, untag_source: source, paid, tags } = parse(header);
  const url = '/' + date.slice(0, 10).replaceAll('-', '/') + '/untag-' + id + '/';
  assert(!ids.has(id) && source === 'https://utgd.net/article/' + id + '/', url);
  ids.add(id);
  const label = id === 20425 ? 'UNTAG 摘要' : paid ? 'UNTAG 试读' : 'UNTAG';
  assert(tags[0] === label && tags.includes('UNTAG'), url);
  counts[id === 20425 ? 'summary' : paid ? 'preview' : 'full']++;
  const listing = topics('article[data-publication="UNTAG"] a.story-link[href="' + url + '"]');
  assert.equal(listing.length, 1, url);
  const $ = load(dist(url + 'index.html'));
  const content = $('[data-post-content]');
  assert.equal($('.credits .access-label').text(), id === 20425 ? '摘要' : paid ? '试读' : '', url);
  if (paid) assert.equal($('.reading-gate p').text().trim(), '全文已发布在 UNTAG Premium', url);
  if (id === 20230) assert(content.text().includes('使用 `、*、**'), 'Notion Markdown example');
  const expected = load(md.render(body), {}, false);
  if (paid) {
    // The archive's final quote becomes the membership link outside the rendered body.
    const quote = expected.root().children().last();
    assert(quote.is('blockquote') && quote.prev().is('hr'), url);
    assert.equal(quote.find('a').attr('href'), source);
    quote.prev().remove();
    quote.remove();
  }
  const plain = text(expected.root());
  assert.equal(text(content), plain, url);
  assert.equal(search.get(url)?.text, plain, 'Search differs at ' + url);
  assert.equal(search.get(url)?.access, id === 20425 ? '摘要' : paid ? '试读' : undefined);
  assert.equal(search.get(url)?.title, title);
  assert.equal(content.find('script,object,embed,iframe,form').length, 0, url);
  assert.equal($('.credits a[href*="sspai.com"]').length, 0, url);
  const cta = paid ? '阅读全文' : '在 UNTAG 阅读原文';
  const checkLink = root => assert(root.find('a[href="' + source + '"]').toArray()
    .some(el => $(el).text().trim() === cta), 'Source link missing at ' + url);
  checkLink(paid ? $('.reading-gate') : content);
  if (rss.has(url)) {
    counts.rss++;
    if (paid) counts.rssPaid++;
    const item = rss.get(url).root();
    if (paid) {
      const prompt = item.children().last();
      assert.equal(prompt.find('a').attr('href'), source);
      assert.equal(text(prompt), '全文已发布在 UNTAG Premium');
      prompt.remove();
    } else checkLink(item);
    assert.equal(text(item), plain, 'RSS differs at ' + url);
    for (const el of item.find('img,video')) assert(el.attribs.src.startsWith('https://ifoxfactory.com/img/in-post/untag/'), url);
  }
  const prefix = '/img/in-post/untag/' + id + '/';
  const refs = [$('.cover img').attr('src'), ...content.find('img,video').toArray().map(el => el.attribs.src)];
  assert.equal(refs[0], prefix + 'banner.webp', url);
  assert.deepEqual(refs.slice(1), expected('img,video').toArray().map(el => el.attribs.src), url);
  assert.equal(content.find('video').length, content.find('video[controls]').length, url);
  for (const ref of refs) {
    assert(ref.startsWith(prefix), ref);
    if (media.has(ref)) continue;
    assert(readFileSync(join('dist', ref)).equals(readFileSync(join('public', ref))), ref);
    media.add(ref);
    if (/\.(mp4|webm)$/.test(ref)) counts.videos++;
    else counts.images++;
  }
}
assert.deepEqual([counts.full, counts.preview, counts.summary, counts.images, counts.videos], [46, 120, 1, 565, 9]);
for (const path of readdirSync('dist/img/in-post/untag', {recursive:true, withFileTypes:true})) {
  if (path.isFile()) assert(media.has(join(path.parentPath, path.name).replaceAll('\\','/').slice(4)), path.name);
}
console.log('UNTAG verified', { ...counts, allPosts: entries.length });
