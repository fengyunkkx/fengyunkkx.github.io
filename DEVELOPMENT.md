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

在 Astro 工作目录内使用 `git switch astro-niltavi` 切回图文列表版，使用 `git switch ifox-editorial` 进入杂志版。两个版本沿用同一份依赖。切换分支后，`npm run dev` 可预览源码，`npm run build` 可更新静态预览目录。

### 杂志版

- 左上角的站点标识位于 `src/layouts/Layout.astro`。首页与内页共用 `src/components/Masthead.astro`，其中山景由 `Hills.astro` 绘制。刊名用五个汉字排版，调整字数时需要同时调整分组和字号。
- `Stories.astro` 按日期倒序显示文章，编号从最早一篇的 001 开始。鼠标悬停或键盘聚焦文章时，侧栏显示这篇的题图与摘要。随机阅读遵循所选年份。窄屏列表和网格视图把题图放回原文标题旁。
- `Shelf.astro` 展示文章数最多的六个标签。`TitleText.astro` 在构建时为中文标题分词，以减少换行拆词。
- 刊名和标题使用本地 Noto Serif SC 子集，Fengyun 字样使用 Mrs Saint Delafield 子集。授权文件位于 `public/fonts/`。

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

- `theme/` 是 [Niltavi UI](https://github.com/niltavi/niltavi-ui/tree/d773dda28e5251dba55e1713ff5b767d9a7792c0) 的原版主题，保留 MIT 许可。网站样式在 `src/styles/`，插图在 `Hills.astro` 和 `Art.astro`。调整图标母版后运行 `npm run icons`。
- DM Sans 和标题使用的 Noto Serif SC 子集随站点提供，字体目录附有 OFL 许可。新添中文标题可使用系统宋体回退。
- RSS 在 `/feed.xml`，保留最新十篇全文及旧条目标识。LiveRe 留言仅在读者展开关于页的留言区后按需加载。正文的站外图片仍由各图床提供。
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
