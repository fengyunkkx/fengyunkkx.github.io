// Run in the iFoxFactory Astro source root. See README.md.
// The only input is the reviewed public Markdown export, never the editorial database.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse, stringify } from 'yaml';
import sharp from 'sharp';

const [archive, mode = '--dry-run'] = process.argv.slice(2);
assert(archive && ['--dry-run', '--write', '--check'].includes(mode) && process.argv.length <= 4,
  'node scripts/import/untag.mjs "<archive>/Markdown/Markdown" [--dry-run|--write|--check]');
assert(existsSync('_posts') && existsSync('src/lib/posts.ts') && existsSync('public/CNAME'),
  'Run from the Astro blog source root.');
const read = file => readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
const hash = data => createHash('sha256').update(data).digest('hex');
const posts = new Map();
const sources = [];
const files = [];
const localRef = /\]\(((?:images|media)\/[^)]+)\)/g;
for (const folder of readdirSync(archive, { withFileTypes: true })) {
  if (!folder.isDirectory()) continue;
  const dir = join(archive, folder.name);
  const input = read(join(dir, folder.name + '.md'));
  sources.push(input);
  const [, header, body] = input.match(/^---\n([\s\S]+?)\n---\n+([\s\S]+)$/) ?? [];
  assert(header && body, folder.name);
  const { title, author, date, source, untag_id: id, paid, preview_only, tags = [] } = parse(header);
  assert(Number.isSafeInteger(id) && !posts.has(id) && source === 'https://utgd.net/article/' + id + '/', folder.name);
  assert(typeof paid === 'boolean' && paid === preview_only, title);
  assert(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(date) && body.startsWith('# ' + title + '\n\n'), title);
  const summaryOnly = id === 20425;
  if (paid) {
    const note = summaryOnly ? '本篇没有免费试读正文。' : '以上为免费试读。';
    assert(body.trimEnd().endsWith('> ' + note + '[前往 UNTAG 阅读全文](' + source + ')'), title);
  }
  const assets = new Map();
  for (const [, ref] of body.matchAll(localRef)) {
    if (assets.has(ref)) continue;
    assert(/^(images\/(banner|\d+)\.(png|jpg|gif)|media\/video-\d+\.(mp4|webm))$/.test(ref), ref);
    const path = join(dir, ref);
    const digest = hash(readFileSync(path));
    files.push(id + '/' + ref + ' ' + digest);
    assets.set(ref, { path, digest });
  }
  const label = summaryOnly ? 'UNTAG 摘要' : paid ? 'UNTAG 试读' : 'UNTAG';
  // The SSPAI edition of the theme reserves "source" and "preview" for SSPAI links.
  const meta = {
    title, date: date + ':00', author, untag_id: id, untag_source: source, paid, preview_only,
    subtitle: paid ? 'UNTAG 会员文章 · ' + (summaryOnly ? '公开摘要' : '免费试读') : undefined,
    tags: [...new Set([label, 'UNTAG', ...tags.map(tag => tag.trim()).filter(Boolean)])],
  };
  posts.set(id, { body, meta, assets });
}

// The digest includes the public text, its access labels and every referenced asset.
// Do not reuse this import for unreviewed, extended or private versions.
assert.equal(hash(sources.sort().join('') + files.sort().join('\n')),
  'e0c7996250701d529e02cd5a874f58f71a1fab8ddcb22868fe0967c9acb5bcb8',
  'The export differs from the 2026-12-18 public snapshot. Review it before importing.');
assert.equal(posts.size, 167);
assert.equal(files.length, 574);

const pending = [];
let total = 0;
let covers = 0;
function plan(file, data) {
  const text = typeof data === 'string';
  total += text ? Buffer.byteLength(data) : data.length;
  if (existsSync(file)) {
    assert(text ? read(file) === data : readFileSync(file).equals(data), 'Conflicting file: ' + file);
  } else {
    assert(mode !== '--check', 'Missing: ' + file);
    if (mode === '--write') pending.push({file, data});
    else pending.push({file});
  }
}

for (const [id, { meta, body, assets }] of posts) {
  const prefix = '/img/in-post/untag/' + id + '/';
  for (const [ref, asset] of assets) {
    const data = readFileSync(asset.path);
    assert.equal(hash(data), asset.digest, asset.path);
    if (ref.startsWith('images/banner.')) {
      const webp = await sharp(data).rotate().resize({ width: 1200, withoutEnlargement: true })
        .webp({ quality: 86 }).toBuffer();
      meta['header-img'] = prefix + 'banner.webp';
      covers += webp.length;
      plan('public' + meta['header-img'], webp);
    } else {
      plan('public' + prefix + ref.split('/')[1], data);
    }
  }
  assert(meta['header-img'], meta.title);
  let text = body.slice(('# ' + meta.title + '\n\n').length)
    .replace(/^!\[题图\]\(images\/banner\.(?:png|jpg)\)\n+/, '')
    .replace(/^\[▶ 视频（本地文件）\]\(media\/(video-\d+\.(?:mp4|webm))\) · (\[原视频\]\(.+\))$/gm,
      (_, name, link) => '<video controls playsinline preload="metadata" src="' + prefix + name + '"></video>\n\n' + link)
    .replace(/\]\(images\/(\d+\.(?:png|jpg|gif))\)/g, '](' + prefix + '$1)')
    .trim();
  // The original backtick example would otherwise swallow the next code span.
  if (id === 20230) text = text.replace('**Markdown 标记**：使用 ` 、', '**Markdown 标记**：使用 <code>&#96;</code>、');
  assert(text && !/\]\((images\/|media\/|file:)/.test(text), meta.title);
  if (!meta.paid) text += '\n\n---\n\n[在 UNTAG 阅读原文](' + meta.untag_source + ')';
  const file = '_posts/' + meta.date.slice(0, 4) + '/' + meta.date.slice(0, 10) + '-untag-' + id + '.md';
  plan(file, '---\n' + stringify(meta, { lineWidth: 0 }) + '---\n\n' + text + '\n');
}

// Validate the entire batch before creating anything. No file is overwritten.
if (mode === '--write') {
  for (const { file, data } of pending) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data, { flag: 'wx' });
  }
}
console.log({mode, posts: posts.size, media: files.length, bytes: total, coverBytes: covers,
  newFiles: pending.length});
