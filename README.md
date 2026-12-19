# 沨沄的博客

当前版本使用 Astro 6、React、HeroUI 3 与 Tailwind CSS 4。页面构建成静态文件，全文搜索在浏览器内完成。原版博客介绍是站内的一篇文章，源文件为 `_posts/2017/2017-01-02-README.md`。

## 目录结构

```text
_posts/YYYY/           按年份存放的文章原稿，网址由文章头部日期和文件名生成
public/                原样发布的静态文件，路径即网址
  img/in-post/         文章配图（含 sspai/、untag/ 导入的媒体）
  myindex/ navigation/ 导航页的图标与旧资源
  fonts/               标题与签名字体子集及授权
src/
  pages/               路由页面
  layouts/             页面外框
  components/
    layout/            站点外框：顶栏控件、狐狸标志、离线提示、通知页
    masthead/          刊头：签名、山景、左岸
    stories/           文章列表：列表/瀑布流/报纸视图、文章卡片、视图切换
    post/              文章页：配图、标题分词、试读标记与渐隐
    directory/         导航页与软件下载页
  lib/                 文章解析、排版与格式化
  data/                跳转表、主题标签、本地图片、导航数据
  content/about/       中英文简介
  styles/              网站样式
  assets/              构建时引用的字体与图标母版
theme/                 Niltavi UI 主题（MIT）
.github/workflows/     推送到 main 后构建并发布到 GitHub Pages
scripts/
  import/              少数派、UNTAG 归档导入
  verify/              构建后的内容、导航、链接校验
  icons.mjs            生成站点图标
  title-glyphs.mjs     检查和更新标题字体用字
```

## 本地运行

使用 Node.js 22.12 或更高的受支持版本。在项目目录执行以下命令。

```sh
npm ci
npm run dev
```

运行 `npm test` 可依次检查 TypeScript、生成静态站点并校验文章、导航、站内链接和锚点。使用 `npm run preview` 查看最近一次构建。构建目录为 `dist/`，线上根域名由 `astro.config.mjs` 和 `public/CNAME` 定义。

## 本地版本

在当前分支直接运行 `npm run dev` 预览整合后的站点。此前的图文列表版保存在 `astro-niltavi`，杂志版保存在 `ifox-editorial`，导入文章前的版本保存在 `ifox-journal`。

### 首页与文章

- 左上角、浏览器标签和首页的无障碍标题统一使用 `src/lib/format.ts` 中的站点名称。
- `Masthead.astro` 负责花体签名与湖上的纸船。山景和左岸分别由 `Hills.astro` 和 `Shore.astro` 绘制。左岸使用山景的坐标系，向左延伸 500 个单位。
- 文章卡片 `StoryCard.astro`、视图切换 `ViewSwitcher.astro` 和瀑布流排布 `src/lib/masonry.ts` 由首页和档案室共用。卡片的样式由外层的 `data-view` 决定：`list` 为带缩略图的行，`grid` 为瀑布流卡片。档案室的按年和列表视图使用同一张卡片的紧凑行。
- `Stories.astro` 按日期倒序输出全部文章。首页默认使用报纸视图，也可切换到列表或瀑布流。读者的选择保存在 `fox-home-view`，此前保存在 `fox-view` 的旧选择会被清除，因此所有读者首次打开时都看到报纸视图。列表和瀑布流在接近底部时会自动显示下 10 篇，切换年份后从该年的首批文章开始。禁用 JavaScript 或浏览器不支持 `IntersectionObserver` 时直接显示全部文章，并使用瀑布流。
- 报纸视图移植自 [Niltavi FreshRSS Theme](https://github.com/niltavi/niltavi-freshrss-theme) 的 Paper 视图。`Paper.astro` 提供版面框架和样式，`src/lib/paper.ts` 把当前年份的文章按版排在 24 列网格上：每版以一篇头条开头，依次放在左侧、右侧或通栏，其余文章逐栏填满。版面放不下时先去掉配图，再截短摘要，只剩标题。报纸视图比正文栏宽，最宽 96rem，两侧保留页边距。栏数随宽度变化（窄于 560px 1 栏，窄于 860px 2 栏，窄于 1240px 3 栏，否则 4 栏）。报纸视图下首页不上下滚动：顶部的山景插图和页脚隐去，版面占满窗口余下的高度，用左右按钮、方向键、鼠标滚轮、触控板滑动或手机左右滑动翻页。每次翻页都有滑动动画，动画结束前不接受下一次翻页。一次滑动只翻一版，触控板松手后的惯性滚动算作同一次手势，停顿约 0.2 秒后的滚动才算新手势。浏览器空闲时预先排好当前版之后的两版并加载其中的配图。每一版的报头都印着站名和「文章」「档案室」「关于」三个链接，翻页时随版面一起移动；宽窗口下搜索和主题按钮放在右下角，窄窗口下它们固定在报头右端，不随翻页移动。窗口矮于 30rem 时恢复普通滚动。较矮的版面会缩小头条配图并让头条少占一些高度，单栏时每版第一篇也按头条排。切换到列表或瀑布流时，山景插图重新出现在顶部，页面恢复滚动。山景插图同时放在「关于」页面顶部。首页 HTML 较大，报纸要等整页下载完才排版。排好之前，窗口中央显示这幅山景，顶栏、翻页条和报纸都先隐去；第一版排好并等配图解码（最多 1.2 秒）后，山景淡出、报纸淡入。脚本 8 秒内没有跑完时撤掉山景，避免一直停在加载画面。窗口大小变化后重新排版并停在原来的文章。
- 除首页外，所有页面都印在同一张「纸」上（`Layout.astro` 中的 `.sheet`，样式在 `site.css`）：宽度、页边距、圆角和报头与首页报纸视图一致，报头印着狐狸、站名和「文章」「档案室」「关于」，搜索和主题按钮在报头右端。纸占满窗口，页面本身不滚动，正文在报头下方的纸内上下滚动。窗口矮于 30rem 或打印时恢复整页滚动。纸内的滚动位置在返回该页时恢复。
- 文章页在宽于 48rem 的窗口上按杂志分栏排版（`src/lib/folio.ts`）：宽于 72rem 时一版三栏，否则两栏。第一版的开篇沿用原来的题图版式（标题压在题图上，四种排法之一），三栏时占前两栏，两栏时占满第一版；正文从下一栏开始，首段首字下沉。图片、代码块和表格不跨栏、不高于一栏。版面下方是和首页相同的翻页条，用左右按钮、方向键、PageUp/PageDown、滚轮、触控板或左右滑动翻页，中间显示「第 n / N 版」。左下角的「目录」列出每个标题所在的版，点击直接翻过去；正文里的锚点和脚注同样会翻到对应的版。窗口大小变化或图片载入后重新分栏，停在原来那段文字。窄窗口上文章保持在纸内上下滚动，沿用原来的折叠目录和阅读进度条。
- 「关于」是人物专访式的版面：左侧是名字和座右铭，右侧是山景，简介按分隔线拆成几块并排，联系方式和友情链接在右栏。档案室的报头标出文章数、标签数和年份范围，宽屏下按年视图分两栏排列。404 和离线页是「号外」版面，下方列出最新的四篇文章。
- 旧的 `/page2/` 等地址跳转到首页对应批次的第一篇。点击纸船会从当前年份范围内随机打开一篇，包括尚未展开的文章。
- 档案室（`/tags/`）支持按标签和月份交叉筛选，年份和月份在桌面端位于文章左侧。文章默认按年分组，也可切换到列表或瀑布流，`?view=list` 和 `?view=grid` 对应后两种。选定年份或月份后，结果标题显示所选标签和时间段。旧的 `/archive/` 链接会保留日期参数和书签，跳转到档案室。
- `TitleText.astro` 在构建时给中文标题分词，英文产品名与专门术语可在该组件中补充。标题使用本地 Noto Serif SC 子集，签名使用 Mrs Saint Delafield 子集，授权文件位于 `public/fonts/`。

## 发布文章

继续把 Markdown 放在对应年份的目录，即 `_posts/YYYY/YYYY-MM-DD-slug.md`。保留原有的文件名大小写及元数据格式。年份目录只用于整理，不影响网址。构建时按文章头部的日期生成固定链接，修改日期或 slug 会改变访问地址。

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

### 文章合并与主题标签

`_posts` 保留原稿。站点用 `src/data/post-redirects.json` 记录逐篇核对过的重复稿，旧网址直接跳到保留版。新旧网址都要用文章头部日期生成。优先保留 UNTAG，其次为本站稿，最后为少数派。试读与转载节选重合时保留正式试读。相同主题的系列文章、不同用途的教程仍各自保留。

本次 368 份原稿中，37 个旧网址改成跳转，331 篇进入首页、归档、搜索和订阅候选列表。用 `src/data/post-topics.json` 按文章 slug 配置一至两个本站主题，未配置的文章沿用头部标签。平台名和试读状态不作主题标签。原来的 `/tags/#untag` 和 `/tags/#少数派` 等书签仍可筛选来源。

试读和仅有摘要的文章在列表中单独标注。锁下的入口优先使用会员原文地址，没有单独会员链接时使用原文地址。渐隐部分只绘制装饰线，不存放额外正文。RSS 保留原文入口，搜索只取公开正文。

### 少数派归档

2026-12-03 的导出包含 208 份 Markdown。按原文链接中的文章编号合并 47 对内容相同的栏目版和会员版，保留 161 篇。合并重复稿后站内展示其中 125 篇。原稿目录应保存在仓库之外。

导入脚本在写入 `_posts` 前截取试读，只复制题图和保留段落引用的媒体。试读页提供会员版或原文入口。搜索和 RSS 使用相同的节选。Vantage Calendar 合并后的文章仍有 7 张失效动图，正文已做说明。

- `preview: official` 按未登录读者可见的试读范围选取，两个入口范围不一致时取较短的一版。少数派另行发布的 DropIt 和 Quicker 节选也按对应的栏目边界截取。仅会员可用的附件链接不随试读导入。
- `preview: excerpt` 用于未单独划分试读范围的栏目文章及 NAS 栏目介绍。按正文可见字符数取前 20%，保留到分界点所在段落的结尾。标题、网址和图片标记不计入字数。

日常构建无需访问原稿或少数派网站。可用以下命令从本次原始导出复核文章和媒体，去掉 `--check` 只会补齐缺失文件。导出内容发生变化时，须重新核对公开试读范围，脚本会拒绝对新版本套用旧的段落编号。

```sh
node scripts/import/sspai.mjs "<导出目录>/Markdown/Markdown" --check
```

### UNTAG 归档

2026-12-18 的公开归档包含 46 篇免费全文、120 篇试读和 1 篇公开摘要。会员文章保留 UNTAG 全文入口。按原日期和文章编号生成网址，同名稿通过上面的跳转表指向保留版。可在 `/tags/#untag` 查看全部 167 篇。

构建只用仓库内的文章和媒体。`npm test` 会一并检查 UNTAG 的原文链接、图片、视频、搜索与 RSS。复核原始归档时，使用已核对过公开范围的 Markdown 目录。脚本会比对正文和媒体的校验值，省略 `--check` 时只模拟导入，使用 `--write` 才会补齐缺失的文件。

```sh
node scripts/import/untag.mjs "<导出目录>/Markdown/Markdown" --check
```

## 外观与资源

- `theme/` 来自 [Niltavi UI](https://github.com/niltavi/niltavi-ui/tree/d773dda28e5251dba55e1713ff5b767d9a7792c0)，保留 MIT 许可。网站样式在 `src/styles/`，插图在 `Hills.astro` 和 `Art.astro`。图标母版在 `src/assets/icon/`，调整后运行 `npm run icons`。
- 签名字体随 `Masthead.astro` 样式内嵌。首屏预加载 DM Sans 和文章标题字库，均使用 `font-display: optional` 避免显示后重新断行。更新主题时保留 `theme/fonts/dm-sans.css` 的这一设置。
- DM Sans 和标题使用的 Noto Serif SC 子集随站点提供，字体目录附有 OFL 许可。标题中缺字会改用系统宋体，同一行的字会高低不齐，所以 `npm test` 会检查所有标题用字都在子集内。新文章的标题用到新字时，用 Python 的 fontTools 从 [Noto Serif SC 可变字体](https://github.com/google/fonts/tree/main/ofl/notoserifsc) 重新生成子集：

  ```sh
  npm run build
  node scripts/title-glyphs.mjs --write
  fonttools varLib.instancer "NotoSerifSC[wght].ttf" wght=600 --update-name-table -o NotoSerifSC-SemiBold.ttf
  pyftsubset NotoSerifSC-SemiBold.ttf --text-file=public/fonts/noto-serif-sc-titles.txt --flavor=woff2 --output-file=public/fonts/noto-serif-sc-titles.woff2
  ```
- RSS 在 `/feed.xml`，保留最新十篇的公开内容及旧条目标识。两篇 Quicker 文章的 19 张原始配图保存在 `public/img/in-post/` 中。构建时通过 `src/data/local-images.json` 将旧链接替换为站内路径并标明原始尺寸，原文 Markdown 保持不变。少数派的 17 张图取自 `cdnfile.sspai.com` 上的同名路径，其余 2 张取自原图床。
- 离线脚本只在生产构建与指定正式域名下注册。本地预览不注册。离线阅读不包含第三方资源。

## 迁移复核

保留旧版 Jekyll 生成目录时，可以做完整比对。把路径换成对应的旧站目录，确保它和旧版源文件位于同一项目中。

```sh
npm run build
node scripts/verify/content.mjs ../fengyunkkx.github.io/_site
node scripts/verify/directories.mjs ../fengyunkkx.github.io/_site
node scripts/verify/site.mjs ../fengyunkkx.github.io/_site
```

## 部署

推送到 `main` 后，GitHub Actions（`.github/workflows/deploy.yml`）会用 Node 22 执行 `npm ci` 和 `npm run build`，再把 `dist/` 发布到 GitHub Pages。也可以在 Actions 页面手动运行这个工作流。

不需要再把构建产物提交到其他分支。原来存放构建产物的 `master` 分支已归档为标签 `archive/master`。
