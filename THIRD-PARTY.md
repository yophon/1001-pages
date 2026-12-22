# 第三方内容 / Third-party notices

仓库里这几样不是本项目写的，各按自己的许可证使用，不在根目录 `LICENSE` 的范围里。
The items below were not written for this project. They keep their own licenses and are not covered by the root `LICENSE`.

| 内容 / What | 在哪 / Where | 许可证 / License |
| --- | --- | --- |
| matter-js 0.20.0，Liam Brummitt | `sketchbook/lib/matter.min.js` | MIT，[全文 / full text](sketchbook/lib/matter-LICENSE.txt) |
| Roboto Flex，The Roboto Flex Project Authors | `sketchbook/lib/roboto-flex-latin-standard.woff2` | SIL OFL 1.1，[全文 / full text](sketchbook/lib/roboto-flex-OFL.txt) |
| Cabinet Kai：霞鹜文楷 LXGW WenKai 1.530 的子集，改过名，只留 271 个字 / a renamed 271-glyph subset of LXGW WenKai，LXGW、The Klee Project Authors | `pages/herb-cabinet/index.html`（内嵌 / embedded） | SIL OFL 1.1，[来源、改动和全文 / source, changes and full text](pages/herb-cabinet/font-license.txt) |
| 星位、星等、星座连线 / Star positions, magnitudes and constellation lines: d3-celestial，Olaf Frohn | `pages/planisphere/index.html` | BSD 3-Clause，全文在该文件注释里 / full text in that file's comments |
| 三维单纯形噪声 / 3D simplex noise: webgl-noise，Ashima Arts、Stefan Gustavson | `pages/planet/index.html` | MIT，全文见下 / full text below |
| 着色器里的哈希函数 / Shader hash functions: Hash without Sine，David Hoskins | `pages/` 里大半的页，写着 `.1031` 的那几行 / most pages, the lines using `.1031` | MIT，Copyright (c) 2014 David Hoskins，条文同下 / same terms as below |

几页着色器里的求交和距离公式参照了 Inigo Quilez 公开的写法，用到的地方在注释里注明。
Some shaders follow intersection and distance formulas published by Inigo Quilez, credited in comments where used.

## webgl-noise (MIT)

```
Copyright (C) 2011 by Ashima Arts (Simplex noise)
Copyright (C) 2011-2016 by Stefan Gustavson (Classic noise and others)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
