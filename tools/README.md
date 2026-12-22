# tools

做页、维护目录用的脚本。Node 18 以上，不用装依赖。看网站用不着这些：克隆下来双击 `index.html` 就行。

- `build.mjs`：按 `catalog/pages.json` 生成中文首页 `index.html`、英文首页 `en/index.html` 和 `catalog/search-data.js`；按 `catalog/archive.json` 生成旧页列表 `archive/index.html`、`en/archive/index.html`；按 `catalog/blocks/` 的母本重写各页的受管区块（右上角入口、分享信息），改对页尾的页码；再检查每页的标题、回目录链接、封面、速写链接和英文译名。`--check` 只检查不写。
- `verify.mjs`：查目录结构和站内链接：作品都在 `pages/<slug>/`，换下来的在 `archive/<slug>/`，根目录没有旧位置残留；站内相对链接都指到真实文件和 `#id`，每页能回目录；`404.html` 的旧网址跳转在模拟环境里挨页试一遍。只重读改过的文件，后面跟 slug 只看这几页。
- `look.mjs`：用无头浏览器按正常路径看一页：开场几个时刻各截一张，再把元素库一屏屏往下滚着截。报页面高度（开场时不能跳）和控制台报错。
- `cover.mjs`：拍目录用的两张封面 `cover.webp`、`cover-alt.webp`，784×353。`node tools/cover.mjs <slug> [等主图几毫秒] [元素库选择器] [--only main|alt]`。截图前藏掉滚动条、顶栏、右上角页码和每页导航（`.p1k-nav`），副封面里被顶边切掉半截的“元素库”标题也藏掉。主图不到 706 高时，主封面只取主图那段，底下不会露出元素库。`--only main` 或 `--only alt` 只重拍一张。设 `OUTDIR=<目录>` 先拍到别处和旧图对比，满意了再拷回 `pages/<slug>/`；`PORT` 换调试端口。
- `sheet.mjs`：把各页主封面缩成一张 `catalog/sheet.webp`，给目录页的书口用，同时写 `catalog/sheet.json`。加了页、换了主封面就跑一次；忘了跑，`build.mjs` 会报“缩略大图旧了”。删页、调顺序不用重跑。
- `scan.mjs`：提交前查本机路径、本地地址、密钥样的字符串和白名单以外的外链。
- `check.mjs`：提交前一条命令查完：依次跑 `build.mjs --check`、`verify.mjs`、`scan.mjs`，各自输出照原样打出来，最后汇总，任何一个没过就以 1 退出。后面跟 slug 时，verify 只报这几页。
- `cdp.mjs`：上面几个共用的无头浏览器小驱动。

### 封面的特殊拍法：`pages.json` 的 `shot`

可省。特殊拍法写在这里，重拍一条命令就能复现；命令行给了的参数优先。

- `query`：网址参数。
- `wait`：等主图几毫秒，默认 6000。
- `lib`：元素库选择器，默认 `.lib`。
- `height`：视口高，默认 706；更高时只取最上面 706。
- `hide`：另外要藏掉的元素，CSS 选择器（只藏，位置还留着）。
- `collapse`：拍前直接收起的元素（`display: none`，后面的内容顶上来）。顶栏在文档流里、藏掉会留一条底色时用，比如 017 喷漆模板。
- `drag`：拍主封面前先按住拖一下，不松手就拍。写成 `[起点x, 起点y, 终点x, 终点y, 拖到后再等几毫秒]`，按 1568×706 的窗口算，比如 095 毛衣扯着线头拍。要拖几下就写成几组 `[[…], […]]`，前几下拖完就松手，比如 004 拉链先拉上面的拉头、再拉下面的。
- `altWait`：滚到元素库后等几毫秒再拍副封面，默认 2500；格子进了视口才开演的，要等它演完。
- `alt: false`：副封面是手工拍的，`cover.mjs` 不重拍。

例：`"shot": { "query": "?span=07:20-09:50&km=29-87", "height": 752, "wait": 3500, "hide": "#hero-reset", "alt": false }`

## 加一页

1. 新建 `pages/<slug>/index.html`。页面是单个文件，不依赖别的文件，还要满足这几条：
   - `<title>` 写成 `名字 · 一千零一页`；
   - 不用手写右上角的页码和入口。`<head>` 里写一对空标记 `<!-- 1001:meta --><!-- /1001:meta -->`，`<body>` 开头写一对 `<!-- 1001:nav --><!-- /1001:nav -->`，第 4 步的 build 会按 `catalog/blocks/` 的母本填好：分享用的 og 信息，和右上角“回目录（一千零一页 · 页码）+ GitHub”两个入口；
   - `<html>` 上写 `data-p1k="dark"` 或 `"light"`，看主图右上角是深底还是浅底；只有标题栏挤不下时才再加 ` compact`，只留两个图标。入口和页面自己的控件撞了，在页面样式里设 `--p1k-top`、`--p1k-right` 挪开；挪到左边设 `--p1k-left`，并把 `--p1k-right` 设成 `auto`。别改作品布局去让它；
   - 有页尾的话写成 `000 · 名字`，回目录同样链 `../../index.html`；
   - 元素库的每一格写成 `<section class="spec" id="英文短名">`，开头紧跟 `<header><h3>中文名</h3><span>English</span>`。目录卡片按这个列出元素、链到这一格，中英文名都能搜。
2. 在 `catalog/pages.json` 里放到想要的位置，填上 `slug`、`name`、`summary`、`intro`、`acts`、`cover`、`coverAlt`，从速写本来的再填 `sketch`。再在 `en` 里写英文页名和一句话（最长 22、115 个字符，漏写或超长 build 会报）；没有元素格的页还要写 `en.acts`，有 `sketch` 的写 `en.sketch`。各字段的意思见 `build.mjs` 开头的注释。`summary` 里“；下面”之前的那句会印在卡片上，尽量短。
3. `node tools/look.mjs <slug>`，再加上 `390 844`、`760 900` 这些窄屏宽度，挨个看截图。再设 `DPR=2` 按高清屏截一遍，放大看有没有锯齿、方块、色带。
4. `node tools/cover.mjs <slug>`，`node tools/sheet.mjs`，然后 `node tools/build.mjs`。
5. `node tools/check.mjs`，最后自己再看一眼 diff。

调顺序：只在 `catalog/pages.json` 里挪位置，再跑一次 `node tools/build.mjs`。网址里没有页码，所以挪了也不会变。

改入口或分享信息的样子：只改 `catalog/blocks/` 里的母本（`nav.html`、`meta.html`），再跑 `node tools/build.mjs`，100 页连同旧页一起更新。母本里 `{{#old}}…{{/old}}` 只写进旧页，`{{^old}}…{{/old}}` 只写进有页码的页。

## 换下一页

换下来的页不删，搬进旧页集合 `archive/`，还能打开；它不占页码，不算进总数，也不进首页的书口、搜索和目次。

1. `git mv pages/<slug> archive/<slug>`，两张封面跟着走。作品本身不用改：右上角入口、分享网址和页尾的页码，第 4 步会换成旧页的写法。
2. 把它在 `catalog/pages.json` 里的那一项整个挪到 `catalog/archive.json` 末尾，加两个字段：`was` 是原来的页码（数字），`retired` 是换下的日期（`2026-12-21` 这样写）。
3. 有新页顶上来，就在 `pages.json` 原来的位置登记新页，别的页页码都不动；没有的话，后面的页依次往前挪一位。
4. `node tools/sheet.mjs`（登记了新页才要跑），`node tools/build.mjs`，再 `node tools/check.mjs`。

- 旧网址 `pages/<slug>/`、`<slug>/`、`<slug>.html` 由 `404.html` 跳到 `archive/<slug>/`，按线上有没有这个文件判断，没有名单要改。
- 同一个 slug 重做的，新页放 `pages/<slug>/`，旧的那份照样进 `archive/<slug>/`；旧网址归新页。`look.mjs`、`cover.mjs` 这时要写 `archive/<slug>` 才看旧的那份。
- 列表的样子在 `catalog/archive.html`，两种语言一份模板；卡片和首页是同一个，样式在 `catalog.css` 的“旧页列表”一节。

## 目录页

- `index.html`、`en/index.html` 和 `catalog/search-data.js` 是生成的，别手改。要改样子就改 `catalog/` 里的 `template.html`、`catalog.css`、`catalog.js`，再跑 `build.mjs`。
- 顶上那排是书口：每页封面竖着露一条，指到哪条就翻开哪页。画在一张 2D 画布上，先用 `sheet.webp` 画出全部页面，清楚的封面再由近到远换上；最多摆最近 200 页。头一回打开或刷新时从第一页翻起，随手停在近三十页里的一页；从作品页回来，停在刚才那页。
- 书名是写在模板里的矢量字形（Noto Serif SC Black），不用网络字体。两个“一”的长短跟着书口翻到的位置变。
- 卡片和目次的 HTML 只在 `catalog.js` 上半截写一次：`build.mjs` 生成静态部分时也调用它，所以不开脚本看到的和脚本画出来的是同一个样子。
- 首屏是静态写好的最新 24 页，其余按需画，一组 24 页（`catalog.js` 里的 `PER`）。封面懒加载，副封面等鼠标第一次移上来才拿。
- 搜索：页名、页码、一句话、封面说明、玩法、元素的中英文名先能搜；完整介绍这些只用来搜索的字在 `search-data.js`，第一次碰搜索框才加载。
- 网址记着状态：`?q=` 搜索词，`?sort=old` 从头排，`?p=2` 第几组，`#index` 到页底的目次。
- 搜索时，书口和目次里没对上的页会退暗，书口翻到第一个结果。
- 键盘：`/` 搜索，`Esc` 清空、再按一次离开，回车打开第一个结果，`↓` 跳进结果，`←` `→` 翻组；焦点在书口翻开的那页上时，`←` `→` 改成一页页翻，`Home` `End` 到头尾。
- 想在别处预览、不动仓库：`build.mjs` 的路径都能换，比如 `node tools/build.mjs --out ../preview/index.html --pages check`。生成物（目录页和它旁边的 `catalog/search-data.js`）都写到 `--out` 那里，页面里的相对链接也按它的位置算；`--pages check` 只查各页页码不改。

## 中英两种语言

- 首页一份模板出两个：`index.html` 中文、`en/index.html` 英文。界面上的字都在 `catalog/strings.json`，页名和一句话在 `pages.json`（英文放在 `en` 里），元素的英文名就是各页格子标题里的那个。两种语言的名字在两边都搜得到；只用来搜索的完整介绍只有中文，英文版不加载。
- 头一回打开中文首页、浏览器又不是中文的，转到英文版；点过右上角的切换就记住（`localStorage` 的 `1001-pages:lang`），这个标签页正在逛哪种记在 `sessionStorage` 的同名键里。直接打开英文首页的，不会被转走。
- 作品页不分两份：`catalog/blocks/nav.html` 里的脚本按同一套判断，把入口、标签页标题、“元素库”、复制按钮和页尾换成英文。作品里的字不翻。
- 旧页列表也出两个：`archive/index.html` 中文、`en/archive/index.html` 英文，判断和首页一样。旧页的外壳跟作品页一样换。
- 作品页的分享信息只有中文。首页分享图两张：`catalog/og.jpg`、`catalog/og-en.jpg`。

## 网址

- 每页在 `pages/<slug>/index.html`，线上是 `https://yophon.github.io/1001-pages/pages/<slug>/`。站内链接一律写相对路径、写到具体文件（`../../index.html`、`../<slug>/index.html`），双击打开和线上才都能用。
- 2026-12 以前的旧网址 `<slug>/`、`<slug>/index.html`、`<slug>.html` 靠根目录的 `404.html` 跳：先确认 `pages/<slug>/index.html` 真有才跳，网址参数和 `#` 定位原样带上，前缀从网址里截。加页不用改它，也不在根目录给每页留旧路径。
- slug 别用 `pages`、`archive`、`catalog`、`sketchbook`、`tools`、`docs`、`en`、`index`、`404`。
- 限制：旧网址在 GitHub Pages 上先回 404 状态再由脚本跳，搜索引擎、链接预览、`curl` 不会跟着跳；关了脚本只看到“回目录”；旧的图片地址（`<slug>/cover.webp`）和 `pages.json` 不跳。CDN 会把 404 缓存约十分钟，刚上线那会儿新网址可能短暂还是 404，`404.html` 会改走 `pages/<slug>/index.html` 绕开。

## 无头浏览器

- `cdp.mjs` 默认用 Windows 上的 Edge。别的浏览器或系统，用环境变量 `BROWSER` 指到 Chromium 系浏览器的可执行文件。
- 每次启动用自己的调试端口和临时用户目录，用完只关自己起的那棵进程树，不影响平时开着的浏览器。
- 同时跑几个脚本时，用环境变量 `PORT` 给每个分一个不同的端口。
- 页面每秒会被拉一次前台。不这样的话，显示器休眠后页面会被当成在后台，动画就停了。
