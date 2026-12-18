import type { APIRoute } from 'astro';
import { load } from 'cheerio';
import { siteDescription, siteTitle } from '../lib/format';
import { posts } from '../lib/posts';

function xml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function absoluteLinks(html: string, article: string) {
  const $ = load(html, {}, false);
  $('[href],[src]').each((_, node) => {
    for (const key of ['href', 'src']) {
      const value = $(node).attr(key);
      if (value) $(node).attr(key, new URL(value, article).href);
    }
  });
  return $.html();
}

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://ifoxfactory.com/');
  const now = new Date().toUTCString();
  const items = posts.slice(0, 10).map((post) => {
    const permalink = new URL(post.url, base).href;
    // Existing subscriptions rely on these original, stable HTTP identifiers.
    const guid = 'http://ifoxfactory.com' + post.url;
    const link = post.membership;
    const more = link ? `<p>全文已发布在 <a href="${link.url}">${link.name}</a></p>` : '';
    return `<item>
      <title>${xml(post.title)}</title>
      <description>${xml(absoluteLinks(post.html + more, permalink))}</description>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <link>${xml(permalink)}</link>
      <guid isPermaLink="true">${xml(guid)}</guid>
      ${post.tags.map((tag) => `<category>${xml(tag)}</category>`).join('')}
    </item>`;
  });
  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(siteTitle)}</title>
    <description>${xml(siteDescription)}</description>
    <language>zh-CN</language>
    <link>${xml(base.href)}</link>
    <atom:link href="${xml(new URL('/feed.xml', base).href)}" rel="self" type="application/rss+xml" />
    <pubDate>${now}</pubDate>
    <lastBuildDate>${now}</lastBuildDate>
    ${items.join('\n    ')}
  </channel>
</rss>`;
  return new Response(feed, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
