// Run after "npm run build". An optional Jekyll _site path enables full
// migration checks without making the previous renderer a build dependency.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { load } from 'cheerio';
import { parse } from 'yaml';

const legacy = process.argv[2];
const read = (...path) => readFileSync(join(...path), 'utf8');
const redirects = JSON.parse(read('src', 'data', 'post-redirects.json'));
const localImages = JSON.parse(read('src', 'data', 'local-images.json'));
const expectedMedia = (url) => normalizeURL(localImages[url]?.src ?? url);
const localSources = new Set(Object.values(localImages).map(image => image.src));
const attrs = (nodes, attr) => nodes.toArray().map(node => node.attribs[attr]);
// Posts sit in one folder per year: _posts/YYYY/YYYY-MM-DD-slug.md.
const source = readdirSync('_posts', { recursive: true }).map(path => path.replaceAll('\\', '/'))
  .filter(path => path.endsWith('.md'));
const urls = new Set();
const legacyUrls = new Set();
const importedMedia = new Set();
const previews = new Map();
const search = new Map(JSON.parse(read('dist', 'search.json')).map(post => [post.url, post]));
const counts = { articles: 0, images: 0, videos: 0, codeBlocks: 0, feedEntries: 0 };

function normalizeText(text) {
  // Account for Kramdown smart punctuation and variation selectors.
  return text.replace(/[\s\ufe0e]/g, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/…/g, '...').replace(/—/g, '---').replace(/–/g, '--');
}

function normalizeURL(value) {
  return decodeURI(value).replace(/^https?:\/\/(?:www\.)?ifoxfactory\.com(?:\/|$)/i, '/')
    .replace(/^https:\/utgd\.net/, 'https://utgd.net');
}

function compareArticle(url, $, body) {
  const old = load(read(legacy, url, 'index.html'))('article.post-container');
  assert.equal(old.length, 1, 'Missing legacy article ' + url);
  const anchors = new Set(attrs($('[id]'), 'id'));
  for (const id of attrs(old.find('[id]'), 'id')) {
    assert.ok(anchors.has(id), 'Missing anchor ' + url + '#' + id);
  }
  if (old.find('h1').first().text() === $('h1').text()) old.find('h1').first().remove();
  // Kramdown split a Markdown link containing "|" into two table cells.
  for (const row of old.find('tr')) {
    const original = $(row).children('td').toArray().map(td => $(td).text()).join('|');
    const malformed = /\[([^\]]+\|[^\]]+)\]\((https?:\/\/[^)]+)\)/;
    const match = original.match(malformed);
    if (match) {
      assert.ok(attrs(body.find('a'), 'href').includes(match[2]), 'Unrecovered link ' + match[2]);
      $(row).text(original.replace(malformed, '$1'));
    }
  }
  assert.equal(normalizeText(body.text()), normalizeText(old.text()), 'Body differs at ' + url);
  assert.deepEqual(attrs(body.find('img,source'), 'src').map(normalizeURL),
    attrs(old.find('img,source'), 'src').map(expectedMedia), 'Media differs at ' + url);
  const code = el => el.find('pre code').toArray().map(node => $(node).text());
  assert.deepEqual(code(body), code(old), 'Code sample differs at ' + url);
  const links = new Set(attrs(body.find('a[href]'), 'href').map(normalizeURL));
  for (const link of attrs(old.find('a[href]'), 'href')) {
    assert.ok(links.has(normalizeURL(link)), 'Missing link ' + link + ' at ' + url);
  }
}

for (const path of source) {
  const name = basename(path);
  const raw = read('_posts', path);
  const metadata = parse(raw.split(/^---\s*$/m)[1]);
  const fromLegacySite = !metadata.sspai_id && !metadata.untag_id;
  if (legacy && fromLegacySite) {
    // Older Windows checkouts may mix LF and CRLF for the same Git blob.
    assert.equal(raw.replaceAll('\r\n', '\n'), read(legacy, '..', '_posts', name).replaceAll('\r\n', '\n'),
      'Modified source ' + name);
  }
  const date = String(metadata.date).split(/[ T]/)[0].split('-').map(n => n.padStart(2, '0')).join('/');
  const url = '/' + date + '/' + name.slice(11, -3) + '/';
  assert.ok(!urls.has(url), 'Duplicate URL ' + url);
  urls.add(url);
  const $ = load(read('dist', url, 'index.html'));
  const body = $('[data-post-content]');
  if (Object.hasOwn(redirects, url)) {
    const target = redirects[url];
    assert(!search.has(url) && search.has(target), 'Invalid merged edition ' + url);
    assert.equal(body.length, 0, 'Duplicate body at ' + url);
    assert.equal($('meta[http-equiv="refresh"]').attr('content'), '0;url=' + target);
    assert.equal($('a').attr('href'), target);
    if (fromLegacySite) legacyUrls.add(url);
    // Retain archived media for re-import and for local copies in the original blog posts.
    if (metadata['header-img']) importedMedia.add(metadata['header-img']);
    for (const [, src] of raw.matchAll(/<(?:img|video) [^>]*src="([^"]+)"/g)) importedMedia.add(src);
    continue;
  }
  assert.equal($('h1').text().trim(), metadata.title, 'Wrong page title ' + url);
  assert.equal(body.length, 1, 'Missing article ' + url);
  assert.ok(body.text().trim(), 'Empty article ' + url);
  assert.equal(body.find('h1').length, 0, 'Duplicate heading ' + url);
  if (metadata.sspai_id) {
    const original = 'https://sspai.com/post/' + metadata.sspai_id;
    assert.equal(metadata.source, original);
    if (!metadata.preview) assert.ok(attrs($('.credits a'), 'href').includes(original), 'Missing attribution ' + url);
    assert.ok(metadata.tags.includes('少数派'));
    if (metadata['header-img']) {
      assert.equal($('.cover img').attr('src'), metadata['header-img']);
      importedMedia.add(metadata['header-img']);
    }
    for (const src of attrs(body.find('img,video'), 'src')) {
      assert.ok(src.startsWith('/img/in-post/sspai/'), 'Non-local media ' + src);
      importedMedia.add(src);
    }
    assert.equal(body.find('img').length, (raw.match(/<img /g) ?? []).length, 'Lost image ' + url);
    assert.equal(Boolean(metadata.preview), metadata.tags.includes('少数派试读'));
    if (metadata.preview) {
      assert.ok(['official', 'excerpt'].includes(metadata.preview));
      const links = [metadata.prime ?? original];
      assert.deepEqual(attrs($('.reading-gate a'), 'href'), links, 'Wrong original ' + url);
      assert.equal($('.reading-gate p').text().trim(), '全文已发布在 少数派 Power+ 会员内容', url);
      const text = body.text().replace(/\s+/g, ' ').trim();
      assert.equal(search.get(url).text, text, 'Search must contain only the sample ' + url);
      previews.set(url, { links, text });
    }
  }
  for (const src of attrs(body.find('img[src]'), 'src')) {
    assert.ok(!localImages[src], 'Unresolved remote image ' + src);
    localSources.delete(src);
  }
  assert.equal(body.find('h2,h3,h4,h5,h6').not('[id]').length, 0, 'Missing heading ID ' + url);
  if (legacy && fromLegacySite) {
    compareArticle(url, $, body);
    legacyUrls.add(url);
  }
  counts.articles++;
  counts.images += body.find('img').length;
  counts.videos += body.find('video').length;
  counts.codeBlocks += body.find('pre code').length;
}

assert.deepEqual([...localSources], [], 'Unused local image copies');
for (const url of Object.keys(redirects)) assert(urls.has(url), 'Unknown merged edition ' + url);
assert.equal(counts.articles, search.size);
console.log('Merged editions verified', Object.keys(redirects).length);
const importedDir = 'img/in-post/sspai';
for (const file of readdirSync(join('dist', importedDir), { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const src = join(file.parentPath, file.name).replaceAll('\\', '/').slice('dist'.length);
  assert.ok(importedMedia.has(src), 'Unreferenced archive media ' + src);
}
const feed = load(read('dist', 'feed.xml'), { xml: true });
counts.feedEntries = feed('item').length;
assert.ok(urls.size > 0, 'No posts found');
assert.equal(counts.feedEntries, Math.min(10, urls.size));
for (const node of feed('item')) {
  const item = feed(node);
  const url = new URL(item.children('link').text()).pathname;
  assert.ok(search.has(url), 'Feed contains unknown or retired article ' + url);
  assert.deepEqual(item.children('category').toArray().map(el => feed(el).text()), search.get(url).tags);
  if (previews.has(url)) {
    const sample = load(item.children('description').text(), {}, false);
    const prompt = sample.root().children().last();
    assert.deepEqual(attrs(prompt.find('a'), 'href'), previews.get(url).links);
    prompt.remove();
    assert.equal(sample.root().text().replace(/\s+/g, ' ').trim(), previews.get(url).text);
  }
  assert.ok(item.children('description').text().includes('<p>'));
}
if (legacy) {
  const previous = load(read(legacy, 'feed.xml'), { xml: true });
  // Backdated imports may push older entries out of the ten-item feed.
  for (const node of feed('item')) {
    const item = feed(node);
    if (!legacyUrls.has(new URL(item.children('link').text()).pathname)) continue;
    const old = previous('item').filter((_, el) =>
      previous(el).children('guid').text() === item.children('guid').text());
    assert.equal(old.length, 1, 'Missing original feed identifier');
    assert.equal(item.children('title').text(), old.children('title').text());
  }
  const original = load(read(legacy, 'index.html'));
  assert.deepEqual(legacyUrls, new Set(attrs(original('.card-hit'), 'href')), 'Permalinks changed');
}
console.log('Content verified', counts);
