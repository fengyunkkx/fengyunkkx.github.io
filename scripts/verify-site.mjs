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
assert.equal(home('.brand span').text(), 'iFoxFactory');
assert.equal(home('.personal').text().trim(), 'Fengyun');
assert.equal(home('button.drift[aria-label="随机读一篇"]').length, 1);
assert.equal(index.length, home('a.story-link').length);
const batch = Number(home('#stories').attr('data-batch'));
assert.equal(batch, 10, 'Keep the original page boundaries for bookmarked links');
assert.equal(home('#stories article[hidden]').length, 0, 'All stories should be readable without JS');
assert.equal(home('#stories #more, #stories a[rel="next"]').length, 0);
assert.equal(home('#stories [role="status"]').length, 1);
for (const [i, post] of index.entries()) {
  const row = home('.stories article').eq(i);
  assert.equal(row.is('[data-deferred]'), i >= batch, 'Unexpected initial visibility of ' + post.url);
  if (i > 0 && i % batch === 0) {
    const page = 'page' + (i / batch + 1);
    assert.equal(row.attr('id'), page);
    const redirect = pages.get(page + '/index.html').$('meta[http-equiv="refresh"]');
    assert.equal(redirect.attr('content'), '0;url=/#' + page);
  }
  assert.equal(row.attr('data-year'), post.date.slice(0, 4));
  assert.equal(row.find('time').attr('datetime'), post.date.slice(0, 10));
  assert.equal(row.find('a.story-link').text(), post.title);
  assert.equal(row.find('a.story-link').attr('href'), post.url);
  assert.equal(row.find('.preview > :is(img,svg)').length, 1, 'Missing cover for ' + post.url);
}
for (const post of index) {
  const path = post.url.slice(1) + 'index.html';
  assert.equal(pages.get(path).$('h1').text(), post.title);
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
  const old = load(readFileSync(join(legacy, 'tags', 'index.html'), 'utf8'));
  for (const tag of old('.tag-chip'))
    assert.ok(pages.get('tags/index.html').ids.has(tag.attribs.id), 'Missing tag ' + tag.attribs.id);
  const oldRoutes = paths(legacy).filter((p) => p.endsWith('.html'));
  for (const path of oldRoutes) assert.ok(pages.has(path), 'Missing legacy URL ' + path);
  console.log('Original media, about text, tag anchors and ' + oldRoutes.length + ' HTML paths verified');
}
console.log('Verified ' + references + ' internal references across ' + pages.size + ' HTML documents');
