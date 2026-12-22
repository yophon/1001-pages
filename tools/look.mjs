// 按正常路径看一页：打开、等一会儿、往下滚，存截图并报页面高度和控制台报错。
//   node tools/look.mjs <slug> [宽 高] [网址参数]      例：node tools/look.mjs terminal 390 844 "?name=星河"
//   旧页也认：pages/ 里没有这个 slug 就看 archive/ 里的；两边都有时写 archive/<slug> 指明
//   设 DPR=2 按高清屏截（看锯齿、方块、色带），截图文件名带 @2x
// 截图放在系统临时目录的 1001-pages/look/<slug>/ 下：t300、t1500、t4000、t8000 是开场几个时刻，lib0、lib1… 是元素库一屏一屏往下滚。
// 高度在开场几个时刻要一样（页面不跳）；报错一栏要是空的。
import { launch } from './cdp.mjs';
import { mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [name, W = '1440', H = '900', qs = ''] = process.argv.slice(2);
if (!name) { console.log('用法：node tools/look.mjs <slug> [宽 高] [网址参数]'); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = [`pages/${name}`, `archive/${name}`, name].find(d => /^(pages|archive)\/[a-z]/.test(d) && existsSync(join(root, d, 'index.html')));
if (!dir) { console.log(`pages/、archive/ 里都没有 ${name}/index.html`); process.exit(1); }
const page = join(root, dir, 'index.html'), slug = dir.startsWith('pages/') ? dir.slice(6) : dir.replace('/', '-');
const out = join(tmpdir(), '1001-pages', 'look', slug);
mkdirSync(out, { recursive: true });
const dpr = +(process.env.DPR || 1);
const tag = `${W}x${H}` + (dpr > 1 ? `@${dpr}x` : '');
const b = await launch({ port: +(process.env.PORT || 9410), width: +W, height: +H, dpr });
try {
  const p = await b.open(pathToFileURL(page).href + qs);
  const hs = [];
  let t0 = 0;
  for (const t of [300, 1500, 4000, 8000]) {
    await p.wait(t - t0); t0 = t;
    hs.push(`${t}ms:${await p.evaluate('document.documentElement.scrollHeight')}`);
    await p.shot(join(out, `${tag}-t${t}.png`));
  }
  const total = await p.evaluate('document.documentElement.scrollHeight');
  const lib = await p.evaluate(`(() => { const l = document.querySelector('.lib, main'); return l ? l.getBoundingClientRect().top + scrollY : innerHeight; })()`);
  let i = 0;
  for (let y = lib - 20; y < total; y += +H - 80) { await p.scrollTo(y); await p.wait(1200); await p.shot(join(out, `${tag}-lib${i++}.png`)); }
  console.log('高度', hs.join(' '));
  console.log('报错', JSON.stringify(p.logs.filter(l => l.type !== 'log' && l.type !== 'info' && l.type !== 'log-info')));
  console.log('截图', out);
} finally { await b.close(); }
