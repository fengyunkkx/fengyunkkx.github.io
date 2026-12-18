# 沨沄的博客

当前版本使用 Astro 6、React、HeroUI 3 与 Tailwind CSS 4。页面构建成静态文件，全文搜索在浏览器内完成。原版博客介绍保存在 [README.md](./README.md)。

## 本地运行

使用 Node.js 22.12 或更高的受支持版本。在项目目录执行以下命令。

```sh
npm ci
npm run dev
```

运行 `npm test` 可依次检查 TypeScript、生成静态站点并校验文章、导航、站内链接和锚点。使用 `npm run preview` 查看最近一次构建。构建目录为 `dist/`，线上根域名由 `astro.config.mjs` 和 `public/CNAME` 定义。

## 本地版本

在 Astro 工作目录下执行 `git switch ifox-journal` 打开当前版本。此前的图文列表版保存在 `astro-niltavi`，杂志版保存在 `ifox-editorial`。切换分支后，`npm run dev` 可以预览源码，`npm run build` 可以更新静态预览目录。

### 首页与文章

- 左上角的 iFoxFactory 由 `src/layouts/Layout.astro` 输出。浏览器标签和首页的无障碍标题使用 `src/lib/format.ts` 中的站点名称。
- `Masthead.astro` 负责花体签名与湖上的纸船。山景和左岸分别由 `Hills.astro` 和 `Shore.astro` 绘制。左岸使用山景的坐标系，向左延伸 500 个单位。
- `Stories.astro` 按日期倒序输出全部文章。首页默认使用瀑布流，也可切换到列表。两种视图在接近底部时都会自动显示下 10 篇，切换年份后从该年的首批文章开始。禁用 JavaScript 或浏览器不支持 `IntersectionObserver` 时直接显示全部文章。
- 旧的 `/page2/` 等地址跳转到首页对应批次的第一篇。点击纸船会从当前年份范围内随机打开一篇，包括尚未展开的文章。
- `TitleText.astro` 在构建时给中文标题分词，英文产品名与专门术语可在该组件中补充。标题使用本地 Noto Serif SC 子集，签名使用 Mrs Saint Delafield 子集，授权文件位于 `public/fonts/`。

## 发布文章

继续把 Markdown 放在 `_posts/YYYY-MM-DD-slug.md`。保留原有的文件名大小写及元数据格式。构建时按文章头部的日期生成固定链接，修改日期或 slug 会改变访问地址。

```yaml
---
title: 文章标题
date: 2026-01-01 12:00:00
author: 沨沄极客
tags:
  - 工具
---
```

正文支持 Markdown、脚注及可信的 HTML。文章头部可使用 `subtitle` 与 `header-img`。图片放在 `public/img/in-post/` 下，用 `/img/in-post/…` 引用。编辑中英文简介请修改 `src/content/about/`，网址和工具条目在 `src/data/directories/`。

## 外观与资源

- `theme/` 来自 [Niltavi UI](https://github.com/niltavi/niltavi-ui/tree/d773dda28e5251dba55e1713ff5b767d9a7792c0)，保留 MIT 许可。网站样式在 `src/styles/`，插图在 `Hills.astro` 和 `Art.astro`。调整图标母版后运行 `npm run icons`。
- 签名字体随 `Masthead.astro` 样式内嵌。首屏预加载 DM Sans 和文章标题字库，均使用 `font-display: optional` 避免显示后重新断行。更新主题时保留 `theme/fonts/dm-sans.css` 的这一设置。更换中文字体子集时，同步检查 `site.css` 中补充字库的 `unicode-range`。
- DM Sans 和标题使用的 Noto Serif SC 子集随站点提供，字体目录附有 OFL 许可。新添中文标题可使用系统宋体回退。
- RSS 在 `/feed.xml`，保留最新十篇全文及旧条目标识。两篇 Quicker 文章的 19 张原始配图保存在 `public/img/in-post/` 中。构建时通过 `src/data/local-images.json` 将旧链接替换为站内路径并标明原始尺寸，原文 Markdown 保持不变。少数派的 17 张图取自 `cdnfile.sspai.com` 上的同名路径，其余 2 张取自原图床。
- 离线脚本只在生产构建与指定正式域名下注册。本地预览不注册。离线阅读不包含第三方资源。

## 迁移复核

保留旧版 Jekyll 生成目录时，可以做完整比对。把路径换成对应的旧站目录，确保它和旧版源文件位于同一项目中。

```sh
npm run build
node scripts/verify-content.mjs ../fengyunkkx.github.io/_site
node scripts/verify-directories.mjs ../fengyunkkx.github.io/_site
node scripts/verify-site.mjs ../fengyunkkx.github.io/_site
```

GitHub Pages 可发布 `dist/` 的内容。仓库根目录是 Astro 源码，部署时需使用 Node 构建。
