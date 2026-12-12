// 拍目录用的两张封面，存成 pages/<slug>/cover.webp（主图）和 pages/<slug>/cover-alt.webp（元素库一角）。
//   node tools/cover.mjs <slug> [等主图几毫秒，默认 6000] [元素库的选择器，默认 .lib]
// 在 1568×706 下截，截前藏掉滚动条、页面顶栏和右上角页码，再在浏览器里缩到 784×353，按质量 0.82 存 webp。
// 先开一次页面把网络字体缓存下来再正式拍，免得手写体之类的字还没到就被拍成系统字。
// 没有元素库的页（选择器找不到）只拍主图。
import { launch } from './cdp.mjs';
import { writeFileSync, readFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [slug, waitMs = '6000', libSel = '.lib'] = process.argv.slice(2);
if (!slug) { console.log('用法：node tools/cover.mjs <slug> [等主图几毫秒] [元素库选择器]'); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const page = join(root, 'pages', slug, 'index.html');
if (!existsSync(page)) { console.log(`没有 pages/${slug}/index.html`); process.exit(1); }
const url = pathToFileURL(page).href;
const tmp = mkdtempSync(join(tmpdir(), '1001-cover-'));
const b = await launch({ port: +(process.env.PORT || 9411), width: 1568, height: 706 });
try {
  const warm = await b.open(url); await warm.wait(8000);
  const p = await b.open(url, { width: 1568, height: 706, dpr: 1 });
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  await p.wait(+waitMs);
  await p.evaluate(`document.querySelectorAll('header.hero-head, .folio').forEach(e => e.style.visibility = 'hidden')`);
  await p.wait(300);
  const shots = [['cover.webp', join(tmp, 'a.png')]];
  await p.shot(shots[0][1]);
  if (await p.evaluate(`!!document.querySelector(${JSON.stringify(libSel)})`)) {
    await p.evaluate(`(() => { const l = document.querySelector(${JSON.stringify(libSel)}); const g = l.querySelector('.grid, .spec') || l; scrollTo(0, g.getBoundingClientRect().top + scrollY - 24); })()`);
    await p.wait(2500);
    shots.push(['cover-alt.webp', join(tmp, 'b.png')]);
    await p.shot(shots[1][1]);
  } else console.log(`找不到 ${libSel}，只拍主图`);
  for (const [name, png] of shots) {
    const data = readFileSync(png).toString('base64');
    const webp = await p.evaluate(`(async () => {
      const img = new Image(); img.src = 'data:image/png;base64,${data}'; await img.decode();
      const c = document.createElement('canvas'); c.width = 784; c.height = 353;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, 784, 353);
      return c.toDataURL('image/webp', 0.82).split(',')[1];
    })()`);
    writeFileSync(join(root, 'pages', slug, name), Buffer.from(webp, 'base64'));
    console.log('已存', `pages/${slug}/${name}`);
  }
} finally { await b.close(); }
