export const siteTitle = '沨沄的博客';
export const intro = '探索和折腾 / notes on technology, design & everyday systems';
export const siteDescription = '探索和折腾 | 沨沄，Designer | @FoxGeeker 的个人博客。';
export const github = 'https://github.com/yarin-zhang';
export const formatDate = (date: string) => date.slice(0, 10).replaceAll('-', '.');
export const tagId = (tag: string) =>
  tag
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
export const tagHref = (tag: string) => '/tags/#' + encodeURIComponent(tagId(tag));
