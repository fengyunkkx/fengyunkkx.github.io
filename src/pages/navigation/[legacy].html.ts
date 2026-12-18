import type { APIRoute } from 'astro';

export function getStaticPaths() {
  return ['navigation', 'tools', 'tools-real', 'front', 'bootstrap-demo'].map((legacy) => ({
    params: { legacy },
    props: { to: legacy === 'navigation' ? '/navigation/' : '/navigation/' + legacy + '/' },
  }));
}

// Static hosting has no rewrite rules. Keep old article references, including deep links.
export const GET: APIRoute = ({ props }) => {
  const { to } = props;
  return new Response(
    `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8">
    <title>网页导航 · 沨沄的博客</title>
    <link rel="canonical" href="${to}">
    <script>location.replace("${to}" + location.search + location.hash)</script>
    <noscript><meta http-equiv="refresh" content="0; url=${to}"></noscript>
  </head>
  <body><a href="${to}">打开页面</a></body>
</html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
};
