# 一千零一页

一页做一件东西：一个主题、一个构思，页里只放适合它的东西。打算写满一千零一页。

**在线看：<https://yophon.github.io/1001-pages/>**

![第 001 页 倒影：黄昏的湖，栈道上的大字和水里的倒影](pages/lake/cover.webp)

- **在本地看**：克隆下来，双击 `index.html`。不用安装，也不用构建。
- **速写本**：[一开始的 86 种巨字页脚练习](https://yophon.github.io/1001-pages/sketchbook/overview.html)，有几页是从这里挑出来重做的。

字体从 Google Fonts 加载，连不上时用系统字体。有几页用 WebGL2 实时渲染，请用新版浏览器。有声音的页默认静音。

## 目录结构

```
index.html        目录，由 tools/build.mjs 生成
catalog/          目录的模板、样式、脚本，全站的页面数据 pages.json，blocks/ 里是各页右上角入口和分享信息的母本
pages/<slug>/     一页一个目录：页面 index.html 和两张目录封面
sketchbook/       速写本
tools/            生成目录、截图、拍封面、提交前检查；怎么加一页见 tools/README.md
404.html          旧网址跳到新位置
```
