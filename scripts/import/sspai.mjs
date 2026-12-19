// One-off migration of the 2026-12-03 export. Run outside the site build.
// Only the selected Markdown and its referenced media may enter the blog.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { load } from 'cheerio';
import MarkdownIt from 'markdown-it';
import sharp from 'sharp';
import { parse, stringify } from 'yaml';

const root = process.argv[2];
assert(root, 'Usage: node scripts/import/sspai.mjs <path to private Markdown export> [--check]');
const check = process.argv.includes('--check');
const sha = () => createHash('sha256');
const md = new MarkdownIt();
const articles = new Map();
const media = new Map();
const sources = [];

// Last permitted Markdown block (including the banner, excluding the title).
// Reviewed against the public, signed-out page for each ID, using the shorter
// preview for articles with both column and Prime editions. For an ellipsis
// at the paywall, keep only the complete paragraphs on the public side.
const limits = {
  40974: 3, 41085: 4, 41126: 3, 41169: 12, 41202: 2, 41233: 6, 41265: 2,
  41327: 5, 41389: 2, 41453: 5, 41524: 2, 43092: 15, 43573: 3, 43676: 2,
  43947: 3, 45656: 5, 51894: 12, 51961: 13, 52135: 4, 52176: 9, 52557: 15,
  52669: 15, 52769: 27, 52986: 11, 53126: 20, 53196: 10, 53242: 20, 53336: 22,
  53768: 14, 53839: 20, 53942: 11, 54121: 25, 54281: 12, 54581: 11, 54705: 18,
  54846: 10, 54965: 21, 55153: 21, 55332: 10, 55382: 15, 55715: 9, 55841: 19,
  55961: 15, 56069: 17, 56190: 14, 56279: 11, 56531: 9, 56594: 4, 56687: 5,
  56767: 19, 56789: 12, 56802: 16, 57005: 5, 57092: 16, 57229: 16, 57286: 6,
  57417: 7, 57482: 8, 57585: 8, 57701: 4, 57840: 4, 57963: 12, 63777: 3,
  63889: 5, 63890: 8, 63985: 4, 64089: 6, 64207: 4, 64330: 5, 64446: 5,
  // These open versions repeat the DropIt and Quicker columns.
  45532: 6, 55771: 20,
};

// The public page exposes the entire column entry without a separate preview.
// Measure rendered paragraph text, ignoring Markdown, URLs, headings and media.
function firstFifth(blocks) {
  const size = blocks.map(block => {
    const $ = load(md.render(block), {}, false);
    $('h1,h2,h3,h4,h5,h6,pre').remove();
    return Array.from($.root().text().replace(/\s/g, '')).length;
  });
  let remaining = Math.ceil(size.reduce((sum, n) => sum + n, 0) / 5);
  const last = size.findIndex(n => (remaining -= n) <= 0);
  assert(last >= 0 && size.slice(last + 1).some(Boolean), 'No safe excerpt boundary');
  return blocks.slice(0, last + 1);
}

function select({ id, body, restricted }) {
  const blocks = body.trim().split(/\n\n+/);
  if (!restricted) return { blocks };
  if (!limits[id]) return { blocks: firstFifth(blocks), preview: 'excerpt' };

  const part = blocks.slice(0, limits[id]);
  assert(part.length < blocks.length);
  // A few public previews differ from the subscriber's Markdown.
  if (id === 41169) {
    const topics = Array.from(part[11].matchAll(/^- \*\*(.+?)：\*\*/gm), m => '- ' + m[1]);
    assert.equal(topics.length, 4);
    return { blocks: [part[0], part[10], topics.join('\n')], preview: 'official' };
  }
  if (id === 52135) part[3] = part[3].split('\n')[0];
  if (id === 56190) part[13] = part[13].split('。')[0] + '。';
  if (id === 52669) part[3] = part[3].split('为了统一')[0];
  if (id === 52986) {
    part[5] = part[5].replace(/国外的图书.+?国外大学/, '国外的许多大学').split('而国内教材')[0];
  }
  // The samples don't include these introductions, screenshots or member downloads.
  const omit = {
    41453: [2], 43092: [2, 3, 4, 5, 6, 7, 8, 9, 10], 52669: [7],
    53196: [2, 3], 53768: [2], 54121: [2, 3], 55332: [9], 55715: [7],
    56190: [3, 4], 56531: [7],
  };
  if ([55332, 55715].includes(id)) {
    const index = id === 55332 ? 7 : 5;
    part[index] = part[index].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    if (id === 55715) part[8] = part[8].replace('（点击查看大图）', '');
  }
  return { blocks: part.filter((_, i) => !omit[id]?.includes(i + 1)), preview: 'official' };
}

for (const name of readdirSync(root).sort()) {
  const dir = join(root, name);
  const raw = readFileSync(join(dir, name + '.md'), 'utf8').replaceAll('\r\n', '\n');
  sources.push(raw);
  const [, header, body] = raw.match(/^---\n([\s\S]+?)\n---\n+# [^\n]+\n+([\s\S]*)$/);
  const m = parse(header);
  const id = Number(m.source.split('/').at(-1));
  const article = articles.get(id) ?? { id, body, tags: new Set() };
  assert.equal(article.body, body, 'Different editions at ' + id);
  if (m.source === 'https://sspai.com/post/' + id) Object.assign(article, { dir, m });
  else {
    assert.equal(m.source, 'https://sspai.com/prime/story/' + id);
    article.prime = m.source;
    article.primeId = m.sspai_id;
  }
  for (const tag of [...(m.tags ?? []), ...(m.series ?? [])]) article.tags.add(tag);
  articles.set(id, article);
}

// Block positions and access decisions are specific to this exact export.
// Never carry them over to a revised article or silently publish new IDs.
const snapshot = sha();
sources.sort().forEach(source => snapshot.update(source));
assert.equal(snapshot.digest('hex'), '99501ce5d22cedc9a5b46201a44155c9b49e296aadcf2992cacac3166a8ef882',
  'Archive changed. Review access and preview boundaries before importing.');

function save(file, bytes) {
  if (check || existsSync(file)) {
    const same = typeof bytes === 'string'
      ? readFileSync(file, 'utf8').replaceAll('\r\n', '\n') === bytes
      : readFileSync(file).equals(bytes);
    assert(same, 'Changed file: ' + file);
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes, { flag: 'wx' });
}

async function asset({ dir, id }, ref) {
  assert(/^(images\/(banner|\d+)\.(png|jpg|gif)|media\/video-\d+\.mp4)$/.test(ref));
  const data = readFileSync(join(dir, ref));
  const hash = sha().update(data).digest('hex');
  if (media.has(hash)) return media.get(hash);
  const src = '/img/in-post/sspai/' + id + '/' + ref.split('/')[1];
  const info = { src };
  if (ref.startsWith('images/')) {
    const { width, height, autoOrient, format } = await sharp(data).metadata();
    // Several 2016–17 JPEGs in the export have a .png extension.
    if (format === 'jpeg') info.src = src.replace(/\.png$/, '.jpg');
    info.width = autoOrient?.width ?? width;
    info.height = autoOrient?.height ?? height;
  }
  save('public' + info.src, data);
  media.set(hash, info);
  return info;
}

function repair(id, text) {
  // CommonMark doesn't recognize emphasis next to some Chinese punctuation.
  if ([36510, 36592, 37300, 37354, 37393, 40629, 51240].includes(id)) {
    text = text.replace(/^\*\*(!\[.+?)\*\*$/gm, '$1')
      .replace(/\*\*([^\n*]+?)\*\*/g, '<strong>$1</strong>');
  }
  if (id === 37256) text = text.replace('lnikkila/ Chrome - Panel -tabs', 'lnikkila/chrome-panel-tabs');
  // The export lost the eleventh photo at an empty heading. Its position
  // and caption are also present in the author's existing 3D printer post.
  if (id === 40204) text = text.replace(/^##$/m, '![打印了一半](images/11.jpg)');
  // The stale local file reference repeats the preceding navigation GIF.
  if (id === 43579) text = text.replace(/!\[\]\(file:.*?\.gif\)/, '');
  if (id === 37127 || id === 37179) {
    // No files were exported for these seven retired image-host URLs.
    let first = true;
    text = text.replace(/!\[[^\]]*\]\(http:\/\/ok4yvxl26\.bkt\.clouddn\.com\/[^)]+\)\s*▲?/g, () => {
      const note = first ? '<small>原文中的 7 张演示动图已失效。</small>\n\n' : '';
      first = false;
      return note;
    });
  }
  return text.replace(/^#{2,6}$/gm, '')
    .replace(/\]\(\.\.\/(\d+)\)/g, '](https://sspai.com/post/$1)')
    .replace(/\]\((?:\.\.\/|sspai\.com\/)?tag\/([^)]+)\)/g,
      (_, tag) => '](https://sspai.com/tag/' + encodeURIComponent(tag) + ')')
    .replace('](/p/dcf5db60)', '](https://sspai.com/post/37071)')
    .replace('](/p/de3ade80)', '](https://sspai.com/post/37284)')
    .replace(/(\]\(images\/[^)]+\))(?=\d+\. )/g, '$1\n\n')
    .replace(/ +$/gm, '').trim();
}

const counts = { full: 0, official: 0, excerpt: 0 };
for (const article of articles.values()) {
  const { id, m, prime, primeId, tags } = article;
  article.restricted = !!(m.series || prime || tags.has('付费栏目') || limits[id]);
  const { blocks, preview } = select(article);
  counts[preview ?? 'full']++;
  const header = {
    title: m.title.trim(), date: m.date + ':00', author: m.author,
    source: m.source, sspai_id: id, prime, prime_id: primeId, preview,
    tags: [...new Set([...(preview ? ['少数派试读'] : []), '少数派', ...tags])],
  };
  let text = repair(id, blocks.join('\n\n'));
  const banner = text.match(/^!\[题图\]\((images\/banner\.\w+)\)\n+/);
  if (banner) {
    header['header-img'] = (await asset(article, banner[1])).src;
    text = text.slice(banner[0].length);
  }
  for (const [match, alt, ref] of text.matchAll(/!\[([^\]\n]*)\]\((images\/[^)]+)\)/g)) {
    const { src, width, height } = await asset(article, ref);
    const label = alt.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    text = text.replace(match, () => '<img src="' + src + '" width="' + width + '" height="' + height + '" alt="' + label + '">');
  }
  for (const [match, ref] of text.matchAll(/^\[▶ 视频（本地文件）\]\((media\/[^)]+)\).*$/gm)) {
    const { src } = await asset(article, ref);
    text = text.replace(match, '<video controls playsinline src="' + src + '"></video>');
  }
  assert(!/\]\((images\/|media\/|file:)/.test(text), 'Unresolved path: ' + id);
  const file = '_posts/' + m.date.slice(0, 4) + '/' + m.date.slice(0, 10) + '-sspai-' + id + '.md';
  save(file, '---\n' + stringify(header, { lineWidth: 0 }) + '---\n\n' + text.trim() + '\n');
}
console.log({ sources: sources.length, ...counts, media: media.size });
