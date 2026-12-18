import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';

const legacy = process.argv[2];
const root = 'https://ifoxfactory.com/';
const paths = (dir) => readdirSync(dir, { recursive: true }).map((name) => name.replaceAll('\\', '/'));
const files = new Set(paths('dist'));
const pages = new Map();
const read = (file) => readFileSync(join('dist', file), 'utf8');
for (const file of files) {
  if (!file.endsWith('.html')) continue;
  const $ = load(read(file));
  const ids = $('[id]')
    .toArray()
    .map((el) => el.attribs.id);
  assert.equal(ids.length, new Set(ids).size, 'Duplicate element ID on ' + file);
  pages.set(file, { $, ids: new Set(ids) });
}
let references = 0;
for (const [file, { $ }] of pages) {
  for (const el of $('a[href],link[href],img[src],video[src],source[src],script[src]')) {
    const ref = el.attribs.href || el.attribs.src;
    if (!ref) continue;
    const url = new URL(ref, new URL(file, root));
    if (url.origin !== new URL(root).origin) continue;
    let target = decodeURIComponent(url.pathname.slice(1));
    if (target.endsWith('/') || !target) target += 'index.html';
    else if (pages.has(target + '/index.html')) target += '/index.html';
    assert.ok(files.has(target), file + ' points to missing ' + ref);
    if (url.hash && pages.has(target))
      assert.ok(
        pages.get(target).ids.has(decodeURIComponent(url.hash.slice(1))),
        file + ' points to missing anchor ' + ref,
      );
    references++;
  }
}
const index = JSON.parse(read('search.json'));
const home = pages.get('index.html').$;
assert.equal(home('title').text(), '沨沄的博客');
assert.equal(home('h1').text(), '沨沄的博客');
assert.equal(home('.brand span').text(), '沨沄的博客');
assert.equal(home('.personal').text().trim(), 'Fengyun');
assert.equal(home('button.drift[aria-label="随机读一篇"]').length, 1);
assert.equal(index.length, home('a.story-link').length);
const bySlug = JSON.parse(readFileSync('src/data/post-topics.json', 'utf8'));
const tagPage = pages.get('tags/index.html').$;
const archive = pages.get('archive/index.html').$;
const curated = index.filter(post => Object.hasOwn(bySlug, post.url.split('/').at(-2)));
assert.equal(curated.length, Object.keys(bySlug).length, 'Unknown topic mapping');
assert.equal(new Set(curated.map(entry => entry.title)).size, curated.length, 'Duplicate edition');
assert.equal(home('.stories .meta').text().includes('分钟'), false);
for (const [i, post] of index.entries()) {
  const row = home('.stories article').eq(i);
  const slug = post.url.split('/').at(-2);
  if (Object.hasOwn(bySlug, slug)) {
    assert.deepEqual(post.tags, bySlug[slug]);
    assert.ok(post.tags.length >= 1 && post.tags.length <= 2, post.url);
  }
  assert(!post.tags.some(t => /试读|少数派|UNTAG|会员|付费|Power\+/.test(t)), post.url);
  assert.equal(row.find('.access-label').text(), post.access ?? '', post.url);
  for (const listing of [tagPage, archive]) {
    const link = listing('a.entry[href="' + post.url + '"]');
    assert.equal(link.length, 1, post.url);
    assert.equal(link.find('.access-label').text(), post.access ?? '', post.url);
  }
  assert.equal(row.attr('data-year'), post.date.slice(0, 4));
  assert.equal(row.find('time').attr('datetime'), post.date.slice(0, 10));
  assert.equal(row.find('a.story-link').text(), post.title);
  assert.equal(row.find('a.story-link').attr('href'), post.url);
  assert.equal(row.find('.preview > :is(img,svg)').length, 1, 'Missing cover for ' + post.url);
}
for (const post of index) {
  const path = post.url.slice(1) + 'index.html';
  const page = pages.get(path).$;
  assert.equal(page('h1').text(), post.title);
  assert.equal(page('.reading-gate').length, post.access ? 1 : 0, path);
  assert.equal(page('.credits .access-label').text(), post.access ?? '', path);
  assert.deepEqual(page('.subjects a').toArray().map(el => page(el).text()), post.tags.map(t => '#' + t));
  assert.ok(post.text.length > 0, post.title);
}
if (legacy) {
  const source = join(legacy, '..');
  for (const file of paths(join(source, 'img'))) {
    if (!/\.[^/]+$/.test(file)) continue;
    assert.ok(
      readFileSync(join(source, 'img', file)).equals(readFileSync(join('dist', 'img', file))),
      file,
    );
  }
  for (const lang of ['zh', 'en']) {
    const file = lang + '.md';
    assert.equal(
      readFileSync(join(source, '_includes', 'about', file), 'utf8'),
      readFileSync(join('src/content/about', file), 'utf8'),
    );
  }
  // The topic index intentionally replaces the legacy tag list.
  const oldRoutes = paths(legacy).filter((p) => p.endsWith('.html'));
  for (const path of oldRoutes) assert.ok(pages.has(path), 'Missing legacy URL ' + path);
  console.log('Original media, about text, tag anchors and ' + oldRoutes.length + ' HTML paths verified');
}
console.log('Verified ' + references + ' internal references across ' + pages.size + ' HTML documents');
