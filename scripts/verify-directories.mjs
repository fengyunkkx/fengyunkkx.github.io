// node scripts/verify-directories.mjs [path-to-old-_site]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';

const legacy = process.argv[2];
const read = (...path) => readFileSync(join(...path), 'utf8');
const data = name => JSON.parse(read('src', 'data', 'directories', name + '.json'));
const page = url => load(read('dist', url, 'index.html'));
const hrefs = nodes => nodes.toArray().map(node => node.attribs.href);

for (const path of ['navigation', 'front', 'tools', 'tools-real', 'bootstrap-demo']) {
  const url = path === 'navigation' ? '/navigation/' : '/navigation/' + path + '/';
  const alias = load(read('dist', 'navigation', path + '.html'));
  assert.equal(alias('link[rel=canonical]').attr('href'), url);
  const $ = page(url);
  const ids = $('[id]').toArray().map(node => node.attribs.id);
  assert.equal(ids.length, new Set(ids).size, 'Repeated IDs in ' + url);
  for (const href of hrefs($('a[href^="#"]'))) {
    assert.ok(ids.includes(decodeURIComponent(href.slice(1))), 'Missing target ' + url + href);
  }
}

const myIndex = page('/myindex/');
const entries = data('sites').flatMap(group => group.entries);
const engines = data('engines');
const links = myIndex('a[data-engine]');
assert.equal(links.length, entries.length);
for (const [i, {name, engine, icon}] of entries.entries()) {
  const link = links.eq(i);
  assert.equal(link.text().trim(), name);
  assert.equal(link.attr('href'), engines[engine].home);
  assert.equal(link.attr('data-engine'), engines[engine].search);
  if (icon) assert.ok(existsSync(join('dist', link.find('img').attr('src'))), icon);
}

const bookmarks = hrefs(page('/navigation/')('[id^="bookmarks-"] li a'));
assert.deepEqual(bookmarks, data('bookmarks').flatMap(group => group.entries.map(entry => entry.href)));
const list = hrefs(page('/navigation/tools/')('#di-mainTable li a'));
const table = hrefs(page('/navigation/tools-real/')('#di-mainTable li a'));

if (legacy) {
  const old = filename => load(read(legacy, 'navigation', filename + '.html'));
  assert.deepEqual(bookmarks, hrefs(old('navigation')('dt a')));
  assert.deepEqual(list, hrefs(old('tools')('li a')));
  assert.deepEqual(table, hrefs(old('tools-real')('td a')));
  const before = old('front');
  before('h1').remove();
  const text = body => body.text().replace(/\s/g, '');
  assert.equal(text(page('/navigation/front/')('article.prose')), text(before('body')));
  const originalIndex = load(read(legacy, 'myindex/index.html'));
  assert.equal(entries.length, originalIndex('img[id]').length);
  assert.deepEqual(entries.slice(originalIndex('.popular img').length).map(entry => entry.name),
    originalIndex('.catalog img[id] + p').toArray().map(node => originalIndex(node).text().trim()));
}
console.log('Directories verified', {sites: links.length, bookmarks: bookmarks.length, listed: list.length, downloads: table.length / 2});
