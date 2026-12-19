// Lists the characters set in the serif title face across the built site.
// Usage: node scripts/title-glyphs.mjs [--write | --check]
// Run `npm run build` first. `--write` updates the glyph list used to subset the font,
// `--check` fails when a title needs a character the font does not include.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from 'cheerio';

const list = 'public/fonts/noto-serif-sc-titles.txt';
// Mirrors the elements styled with var(--editorial).
const selector = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  '.page-heading',
  '.editorial',
  '.brand',
  '.month-day',
  '.siblings a',
  '.reading-gate p',
  '.entry > span',
].join(',');
// Headings composed in the browser, such as a chosen tag with a year or month range.
const dynamic = '全部文章年至·–';
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

// Emoji come from the system emoji font.
const skip = /[\s\uFE0F]|\p{Extended_Pictographic}/u;
const used = new Set(ascii + dynamic);
for (const file of readdirSync('dist', { recursive: true })) {
  if (!String(file).endsWith('.html')) continue;
  const $ = load(readFileSync(join('dist', file), 'utf8'));
  for (const char of $(selector).text()) if (!skip.test(char)) used.add(char);
}
const chars = [...used].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('');

if (process.argv.includes('--write')) {
  writeFileSync(list, chars + '\n');
  console.log(`Wrote ${[...chars].length} characters to ${list}`);
} else if (process.argv.includes('--check')) {
  const covered = new Set(readFileSync(list, 'utf8').trimEnd());
  const missing = [...chars].filter((char) => !covered.has(char)).join('');
  assert.equal(
    missing,
    '',
    `Titles use characters missing from the title font. Run node scripts/title-glyphs.mjs --write and subset the font again (see DEVELOPMENT.md).`,
  );
} else {
  console.log(chars);
}
