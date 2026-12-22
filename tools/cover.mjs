// 拍目录用的两张封面，存成 pages/<slug>/cover.webp（主图）和 pages/<slug>/cover-alt.webp（元素库一角）。
//   node tools/cover.mjs <slug> [等主图几毫秒] [元素库的选择器] [--only main|alt]
//   旧页也认：pages/ 里没有这个 slug 就拍 archive/ 里的，拍法看 catalog/archive.json；两边都有时写 archive/<slug> 指明
//   --only main 只拍主封面，--only alt 只拍副封面；另一张原样不动
// 拍法先看 catalog/pages.json 里这页的 shot 字段（都可省），命令行给了的再盖过它：
//   query   网址参数，比如 "?span=07:20-09:50&km=29-87"，放大取一段来拍
//   wait    等主图几毫秒，默认 6000
//   lib     元素库的选择器，默认 .lib
//   height  视口高度，默认 706；比 706 高时只取最上面 706
//   hide    另外要藏掉的元素，CSS 选择器（只藏，位置还留着）
//   collapse 拍前直接收起的元素（display:none，后面的内容顶上来），CSS 选择器；顶栏在文档流里、藏掉会留一条底色时用
//   drag    拍主封面前先按住拖一下、不松手就拍：[起点x, 起点y, 终点x, 终点y, 拖到后再等几毫秒]，按 1568×706 的窗口算；拍完才松手。要拖几下就写成数组套数组，前几下拖完就松手
//   altWait 滚到元素库后等几毫秒再拍副封面，默认 2500；格子进了视口才开演的，等它演完
//   alt     写 false 表示副封面是另外手工拍的（比如先拖一下再拍），这里不重拍它
// 在 1568×706 下截，截前藏掉滚动条、页面顶栏、右上角页码和每页导航，再在浏览器里缩到 784×353，按质量 0.82 存 webp。
// 主图不到 706 高（元素库的顶边在 706 以内）时，主封面只取主图那段，按 784:353 的比例裁中间再缩，免得底下露出元素库。
// 先开一次页面把网络字体缓存下来再正式拍，免得手写体之类的字还没到就被拍成系统字。
// 没有元素库的页（选择器找不到）只拍主图。
// 环境变量：PORT 调试端口（默认 9411，同时跑几个就各用各的）；OUTDIR 把封面存到这个目录，先拍出来和旧图对比，不动仓库里的
import { launch } from './cdp.mjs';
import { writeFileSync, readFileSync, mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const W = 1568, H0 = 706, OW = 784, OH = 353;
const argv = process.argv.slice(2);
const oi = argv.indexOf('--only');
const only = oi < 0 ? null : argv[oi + 1];
const pos = argv.filter((a, i) => !a.startsWith('--') && !(oi >= 0 && i === oi + 1));
const [name, waitArg, libArg] = pos;
if (!name || (only && !['main', 'alt'].includes(only))) {
  console.log('用法：node tools/cover.mjs <slug> [等主图几毫秒] [元素库选择器] [--only main|alt]');
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = [`pages/${name}`, `archive/${name}`, name].find(d => /^(pages|archive)\/[a-z]/.test(d) && existsSync(join(root, d, 'index.html')));
if (!at) { console.log(`pages/、archive/ 里都没有 ${name}/index.html`); process.exit(1); }
const page = join(root, at, 'index.html'), [dir, slug] = at.split('/'), dataFile = `catalog/${dir}.json`;

const entry = JSON.parse(readFileSync(join(root, dataFile), 'utf8')).find(p => p.slug === slug);
if (!entry) console.log(`提示：${dataFile} 里还没有 ${slug}，按默认拍法拍`);
const shot = entry?.shot || {};
const waitMs = +(waitArg ?? shot.wait ?? 6000);
const libSel = libArg ?? shot.lib ?? '.lib';
const H = Math.max(H0, +(shot.height ?? H0));
const query = shot.query ?? '';
const altWait = +(shot.altWait ?? 2500);
const hide = ['header.hero-head', '.folio', '.p1k-nav', shot.hide].filter(Boolean).join(', ');
const wantMain = only !== 'alt';
let wantAlt = only !== 'main';
if (shot.alt === false && wantAlt) {
  if (only === 'alt') { console.log(`${slug} 的副封面是另外手工拍的（${dataFile} 里 shot.alt 是 false），这里不拍`); process.exit(1); }
  console.log(`${slug} 的副封面是另外手工拍的，只拍主封面`);
  wantAlt = false;
}
const outDir = process.env.OUTDIR ? resolve(process.env.OUTDIR) : join(root, at);
mkdirSync(outDir, { recursive: true });

const url = pathToFileURL(page).href + query;
const tmp = mkdtempSync(join(tmpdir(), '1001-cover-'));
const b = await launch({ port: +(process.env.PORT || 9411), width: W, height: H });
try {
  // 先开一遍热缓存，再在同一个标签页里重开。另开一个标签页的话，两页抢显卡，重的页拖一下要几十秒
  const p = await b.open(url, { width: W, height: H, dpr: 1 }); await p.wait(8000); await p.goto(url);
  // 只靠 setScrollbarsHidden 在本机藏不住，再注入一段样式
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  await p.evaluate(`(() => { const s = document.createElement('style'); s.textContent = 'html::-webkit-scrollbar,body::-webkit-scrollbar{display:none!important}html,body{scrollbar-width:none!important}'; document.head.appendChild(s); })()`);
  await p.wait(waitMs);
  await p.evaluate(`document.querySelectorAll(${JSON.stringify(hide)}).forEach(e => e.style.visibility = 'hidden')`);
  if (shot.collapse) await p.evaluate(`document.querySelectorAll(${JSON.stringify(shot.collapse)}).forEach(e => e.style.display = 'none')`);
  await p.wait(300);
  const hasLib = await p.evaluate(`!!document.querySelector(${JSON.stringify(libSel)})`);
  const heroH = hasLib ? await p.evaluate(`Math.round(document.querySelector(${JSON.stringify(libSel)}).getBoundingClientRect().top + scrollY)`) : H;
  const shots = [];   // [文件名, png, 取景高度]
  if (wantMain) {
    const crop = Math.min(H0, heroH);
    if (crop < H0) console.log(`主图只有 ${heroH} 高，主封面只取这一段`);
    if (crop < 480) console.log(`提示：主图太矮（${crop}），封面会放大发虚，看一眼`);
    shots.push(['cover.webp', join(tmp, 'a.png'), crop]);
    const drags = shot.drag ? [shot.drag].flat(Array.isArray(shot.drag[0]) ? 1 : 0) : [];
    for (const [n, [x0, y0, x1, y1, hold = 1500]] of drags.entries()) {
      await p.move(x0, y0); await p.down(x0, y0);
      for (let i = 1; i <= 30; i++) { await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * i / 30, y: y0 + (y1 - y0) * i / 30, button: 'left', buttons: 1, pointerType: 'mouse' }); await p.wait(16); }
      await p.wait(hold);
      if (n < drags.length - 1) { await p.up(x1, y1); await p.wait(200); }
    }
    await p.shot(shots.at(-1)[1]);
    if (drags.length) await p.up(drags.at(-1)[2], drags.at(-1)[3]);
  }
  if (wantAlt) {
    if (hasLib) {
      await p.evaluate(`(() => { const l = document.querySelector(${JSON.stringify(libSel)}); const g = l.querySelector('.grid, .spec') || l; scrollTo(0, g.getBoundingClientRect().top + scrollY - 24); })()`);
      await p.wait(altWait);
      // “元素库”标题常被顶边切掉半截，切到了就藏掉；整个露出来的照留
      await p.evaluate(`document.querySelectorAll('#lib-h, .lib-head, ${libSel} > h2').forEach(e => { const r = e.getBoundingClientRect(); if (r.top < 0 && r.bottom > 0) e.style.visibility = 'hidden'; })`);
      await p.wait(200);
      shots.push(['cover-alt.webp', join(tmp, 'b.png'), H0]);
      await p.shot(shots.at(-1)[1]);
    } else console.log(`找不到 ${libSel}，${wantMain ? '只拍主图' : '没有可拍的副封面'}`);
  }
  for (const [name, png, sh] of shots) {
    const data = readFileSync(png).toString('base64');
    const sw = sh * W / H0, sx = (W - sw) / 2;   // 按 784:353 取中间一段
    const webp = await p.evaluate(`(async () => {
      const img = new Image(); img.src = 'data:image/png;base64,${data}'; await img.decode();
      const c = document.createElement('canvas'); c.width = ${OW}; c.height = ${OH};
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, ${sx}, 0, ${sw}, ${sh}, 0, 0, ${OW}, ${OH});
      return c.toDataURL('image/webp', 0.82).split(',')[1];
    })()`);
    writeFileSync(join(outDir, name), Buffer.from(webp, 'base64'));
    console.log('已存', process.env.OUTDIR ? join(outDir, name) : `${at}/${name}`);
  }
} finally { await b.close(); }
