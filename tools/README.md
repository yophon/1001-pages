# tools

做页用的几个脚本。Node 18 以上，不用装依赖。看的人用不着这些：网站本身不用构建，克隆下来直接打开 `index.html` 就行。

| 脚本 | 做什么 |
| --- | --- |
| `build.mjs` | 按 `pages.json` 重写目录页的卡片和页数、README 的目录表，以及各页右上角和页尾的页码，再检查每页的标题、回目录链接和封面。`--check` 只检查不写 |
| `look.mjs` | 用无头浏览器按正常路径看一页：开场几个时刻各截一张，再把元素库一屏屏往下滚着截。报页面高度（开场时不能跳）和控制台报错 |
| `cover.mjs` | 拍目录用的两张封面 `cover.webp`、`cover-alt.webp`，784×353 |
| `scan.mjs` | 提交前查本机路径、本地地址、密钥样的字符串和白名单以外的外链 |
| `cdp.mjs` | 上面几个共用的无头浏览器小驱动 |

## 加一页

1. 新建 `<slug>/index.html`。页面是单个文件，不依赖别的文件，还要满足这几条：
   - `<title>` 写成 `名字 · 一千零一页`；
   - 右上角放一个 `<a class="folio" href="../index.html">一千零一页 · 000</a>`，页码先随便写，第 4 步的脚本会改对；
   - 有页尾的话写成 `000 · 名字`，回目录同样链 `../index.html`；
   - 元素库的每一格写成 `<section class="spec" id="英文短名">`，开头紧跟 `<header><h3>中文名</h3><span>English</span>`。目录页的卡片按这个列出元素、链到这一格，也拿来搜索。
2. 在 `pages.json` 里放到想要的位置，填上 `slug`、`name`、`intro`、`acts`、`cover`、`coverAlt`、`summary`。各字段的意思见 `build.mjs` 开头的注释。
3. `node tools/look.mjs <slug>`，再加上 `390 844`、`760 900` 这些窄屏宽度，挨个看截图。再设 `DPR=2` 按高清屏截一遍，放大看有没有锯齿、方块、色带。
4. `node tools/cover.mjs <slug>`，然后 `node tools/build.mjs`。
5. `node tools/scan.mjs`，最后自己再看一眼 diff。

调顺序：只在 `pages.json` 里挪位置，再跑一次 `node tools/build.mjs`。网址里没有页码，所以挪了也不会变。

## 无头浏览器

- `cdp.mjs` 默认用 Windows 上的 Edge。别的浏览器或系统，用环境变量 `BROWSER` 指到 Chromium 系浏览器的可执行文件。
- 每次启动用自己的调试端口和临时用户目录，用完只关自己起的那棵进程树，不影响平时开着的浏览器。
- 同时跑几个脚本时，用环境变量 `PORT` 给每个分一个不同的端口。
- 页面每秒会被拉一次前台。不这样的话，显示器休眠后页面会被当成在后台，动画就停了。
