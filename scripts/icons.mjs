import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const save = (file, data) => writeFile(new URL('../public/' + file, import.meta.url), data);
const { resolved: { light, dark } } = JSON.parse(await read('../theme/tokens.json'));
const foreground = (await read('../src/assets/icon/foreground.svg')).match(/<path[\s\S]*?\/>/)[0];
const paper = (await read('../src/assets/icon/background.svg')).match(/<rect[^>]*\/>/)[0];

// Smooth 22.5% corners on the unmasked 1024px canvas.
const tile = '<path class="tile" d="M352 0H672C963 0 1024 61 1024 352V672C1024 963 963 1024 672 1024H352C61 1024 0 963 0 672V352C0 61 61 0 352 0Z"/>';
const style = `<style>
  .tile { fill: ${light.background} } svg { color: ${light.rufous} }
  @media (prefers-color-scheme: dark) {
    .tile { fill: ${dark.background} } svg { color: ${dark.rufous} }
  }
</style>`;
const svg = (size, content) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
${content}
</svg>\n`;

async function raster(size, shape, glyphSize) {
  const base = shape === 'maskable' ? paper : shape === 'tile' ? tile : '';
  const fox = shape === 'mono' ? foreground : style + foreground;
  // Small ICO entries need the 576px glyph enlarged to an even number of pixels.
  const scale = glyphSize ? (glyphSize * 1024) / (size * 576) : 1;
  const group = `<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">${fox}</g>`;
  const image = sharp(Buffer.from(svg(size, base + group)));
  if (shape === 'maskable') image.removeAlpha();
  return image.png().toBuffer();
}

async function ico() {
  const sizes = [16, 32, 48];
  const glyphs = [12, 22, 32];
  const images = await Promise.all(sizes.map((size, i) => raster(size, 'tile', glyphs[i])));
  // ICONDIR followed by one ICONDIRENTRY per PNG.
  const directory = Buffer.alloc(6 + 16 * sizes.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  images.forEach((png, i) => {
    const at = 6 + 16 * i;
    directory[at] = directory[at + 1] = sizes[i];
    directory.writeUInt16LE(1, at + 4);
    directory.writeUInt16LE(32, at + 6);
    directory.writeUInt32LE(png.length, at + 8);
    directory.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([directory, ...images]);
}

await save('favicon.svg', svg(1024, [style, tile, foreground].join('\n')));
await save('favicon.ico', await ico());
await save('apple-touch-icon.png', await raster(180, 'maskable'));
await save('icon-192.png', await raster(192, 'tile'));
await save('icon-512.png', await raster(512, 'tile'));
await save('icon-maskable-512.png', await raster(512, 'maskable'));
await save('icon-monochrome-512.png', await raster(512, 'mono'));
