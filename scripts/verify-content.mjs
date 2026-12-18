// Run after "npm run build". An optional Jekyll _site path enables full
// migration checks without making the previous renderer a build dependency.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';
import { parse } from 'yaml';

const legacy = process.argv[2];
const read = (...path) => readFileSync(join(...path), 'utf8');
const localImages = JSON.parse(read('src', 'data', 'local-images.json'));
const expectedMedia = (url) => normalizeURL(localImages[url]?.src ?? url);
const localSources = new Set(Object.values(localImages).map(image => image.src));
const attrs = (nodes, attr) => nodes.toArray().map(node => node.attribs[attr]);
const source = readdirSync('_posts').filter(name => name.endsWith('.md'));
const urls = new Set();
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

for (const name of source) {
  const raw = read('_posts', name);
  if (legacy) {
    // Older Windows checkouts may mix LF and CRLF for the same Git blob.
    assert.equal(raw.replaceAll('\r\n', '\n'), read(legacy, '..', '_posts', name).replaceAll('\r\n', '\n'),
      'Modified source ' + name);
  }
  const metadata = parse(raw.split(/^---\s*$/m)[1]);
  const date = String(metadata.date).split(/[ T]/)[0].split('-').map(n => n.padStart(2, '0')).join('/');
  const url = '/' + date + '/' + name.slice(11, -3) + '/';
  assert.ok(!urls.has(url), 'Duplicate URL ' + url);
  urls.add(url);
  const $ = load(read('dist', url, 'index.html'));
  const body = $('[data-post-content]');
  assert.equal($('h1').text().trim(), metadata.title, 'Wrong page title ' + url);
  assert.equal(body.length, 1, 'Missing article ' + url);
  assert.ok(body.text().trim(), 'Empty article ' + url);
  assert.equal(body.find('h1').length, 0, 'Duplicate heading ' + url);
  for (const src of attrs(body.find('img[src]'), 'src')) {
    assert.ok(!localImages[src], 'Unresolved remote image ' + src);
    localSources.delete(src);
  }
  assert.equal(body.find('h2,h3,h4,h5,h6').not('[id]').length, 0, 'Missing heading ID ' + url);
  if (legacy) compareArticle(url, $, body);
  counts.articles++;
  counts.images += body.find('img').length;
  counts.videos += body.find('video').length;
  counts.codeBlocks += body.find('pre code').length;
}

assert.deepEqual([...localSources], [], 'Unused local image copies');
const feed = load(read('dist', 'feed.xml'), { xml: true });
counts.feedEntries = feed('item').length;
assert.ok(urls.size > 0, 'No posts found');
assert.equal(counts.feedEntries, Math.min(10, urls.size));
for (const node of feed('item')) {
  const item = feed(node);
  assert.ok(urls.has(new URL(item.children('link').text()).pathname));
  assert.ok(item.children('description').text().includes('<p>'));
}
if (legacy) {
  const previous = load(read(legacy, 'feed.xml'), { xml: true });
  for (const field of ['title', 'guid', 'category']) {
    assert.deepEqual(feed('item ' + field).toArray().map(node => feed(node).text()),
      previous('item ' + field).toArray().map(node => previous(node).text()));
  }
  const original = load(read(legacy, 'index.html'));
  assert.deepEqual(urls, new Set(attrs(original('.card-hit'), 'href')), 'Permalinks changed');
}
console.log('Content verified', counts);
