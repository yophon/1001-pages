# 一千零一页

[English](README.en.md)

一页做一件东西：一个主题、一个构思，页里只放适合它的东西。打算写满一千零一页。

[![首页：书名下面一排书口，每页封面露一条，翻开在第 096 页叶序](catalog/og.jpg)](https://yophon.github.io/1001-pages/)

**在线看：<https://yophon.github.io/1001-pages/>**

| [![蛛网](pages/spider-web/cover.webp)](https://yophon.github.io/1001-pages/pages/spider-web/) | [![锔瓷金缮](pages/mending/cover.webp)](https://yophon.github.io/1001-pages/pages/mending/) | [![老楼剖面](pages/tenement/cover.webp)](https://yophon.github.io/1001-pages/pages/tenement/) |
| --- | --- | --- |
| **100 蛛网** 拉一下丝，振动会传到网心 | **091 锔瓷金缮** 摔碎一只碗，再挑锔钉或金缮修回去 | **076 老楼剖面** 十二户人家跟着时刻起居 |
| [![剪纸](pages/papercut/cover.webp)](https://yophon.github.io/1001-pages/pages/papercut/) | [![光弹](pages/photoelastic/cover.webp)](https://yophon.github.io/1001-pages/pages/photoelastic/) | [![椋鸟群飞](pages/murmuration/cover.webp)](https://yophon.github.io/1001-pages/pages/murmuration/) |
| **097 剪纸** 揭下来，按原来的折法折回去再剪 | **098 光弹** 捏一下透明塑料，应力条纹跟着变 | **087 椋鸟群飞** 指针是游隼，冲进去鸟群裂开再合拢 |

## 拿去用

- **单个元素**：大多数页的下半部分是元素库，把主图里的东西拆成进度条、开关、日历、加载动画这类能直接用的小件。每一格右上角有两个按钮，一个复制这一格的链接，一个复制代码，拿到的是它自己的 HTML、样式和脚本。写到第 100 页时，有 95 页带元素库，一共 809 个元素。
- **整页**：每页就是一个 `index.html`，样式和脚本都写在里面，没有框架，不用构建。可以直接读源码，也可以整个文件丢给 AI 当参考。
- **按名字找**：[首页](https://yophon.github.io/1001-pages/)能搜页名、元素和页码，中英文都行。

## 怎么看

- **在本地看**：克隆下来，双击 `index.html`。不用安装，也不用构建。
- **浏览器**：大半的页用 WebGL2 实时渲染，请用新版浏览器，有独立显卡更顺。
- **声音**：有声音的页默认静音。
- **字体**：首页只用系统字体；大多数作品页从 Google Fonts 加载字体，连不上时用系统字体。
- **语言**：首页和每页的入口、按钮有中英两种。作品里的字是作品的一部分，保留中文。
- **速写本**：[一开始的 86 种巨字页脚练习](https://yophon.github.io/1001-pages/sketchbook/overview.html)，有几页是从这里挑出来重做的。

## 目录结构

```
index.html        中文首页，由 tools/build.mjs 生成
en/               英文首页，同一份模板生成
pages/<slug>/     一页一个目录：页面 index.html 和两张封面
archive/          换下来的旧页，也是一页一个目录；列表 index.html 是生成的
catalog/          首页的模板、样式、脚本；全站的页面数据 pages.json；界面文字 strings.json；
                  blocks/ 里是各页右上角入口和分享信息的母本
sketchbook/       速写本
docs/             题材备忘
tools/            生成首页、截图、拍封面、提交前检查；怎么加一页见 tools/README.md
404.html          旧网址跳到新位置
```

## 许可证

[MIT](LICENSE)。商用、修改、再发布都可以，保留版权声明就行。仓库里用到的第三方库、字体和数据按各自的许可证，见 [THIRD-PARTY.md](THIRD-PARTY.md)。
