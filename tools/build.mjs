// 一千零一页的目录生成和检查。Node 18 以上，无依赖。
//
//   node tools/build.mjs            按 catalog/pages.json 生成根目录的 index.html 和 catalog/search-data.js，改对各页页码，再检查
//   node tools/build.mjs --check    只检查，不写文件；有不一致就列出来并以 1 退出
//
// 路径默认是仓库里的正式位置，预览或整合时可以换：
//   --root <目录>      站点根，默认 tools/ 的上一级。速写本等站内链接、各页“回目录”的链接都以它为准
//   --data <文件>      页面数据，默认 <root>/catalog/pages.json
//   --catalog <目录>   模板 template.html、样式 catalog.css、脚本 catalog.js，默认 <root>/catalog
//   --works <目录>     各页所在：<works>/<slug>/index.html，默认 <root>/pages
//   --out <文件>       生成的目录页，默认 <root>/index.html；搜索数据生成在它旁边的 catalog/search-data.js。页面里的相对链接都按它的位置算
//   --pages write|check|skip   各页右上角和页尾的页码：改写（默认）、只查不写、不管
//
// pages.json 是目录的唯一数据源，页码就是它在数组里的位置（第一项是 001）。调顺序只要挪 pages.json 里的项。
// 每项的字段：
//   slug       目录名，也是网址：pages/<slug>/
//   name       页名，和页面里的 h1、<title> 一致
//   summary    一句话说这页是什么。卡片上显示“；下面”之前的部分，全文用来搜索
//   intro      这页的完整介绍，不显示，只用来搜索
//   acts       这页能怎么玩的几个短语；没有元素库的页，卡片的展开清单里列这些
//   sketch     可选，{ href, text }：这页从速写本哪一节来，href 相对站点根
//   cover      <slug>/cover.webp 的 alt；coverAlt 是悬停换上的 <slug>/cover-alt.webp 的 alt
// 卡片上的元素清单从各页的元素格（<section class="spec" id=…> 里的 h3 和英文小字）读出来，不用另外写。

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve, relative, sep } from 'node:path';
import vm from 'node:vm';

const TOTAL = 1001;
const pad = n => String(n).padStart(3, '0');
const posix = p => p.split(sep).join('/');
const rel = (from, to) => { const r = posix(relative(from, to)); return r ? r + '/' : ''; };
const plain = s => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|#39);/gi, (_, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))
    : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e.toLowerCase()]);

// 读 catalog.js 的上半截（纯函数），和浏览器里用的是同一份
export const loadCatalog = file => vm.runInNewContext(readFileSync(file, 'utf8') + '\n;Catalog', {});

// 从一页里读元素格：<section class="spec" id="…"><header><h3>中文</h3><span>English</span>
export const elementsOf = (file, problems = []) => {
  if (!existsSync(file)) return [];
  const t = readFileSync(file, 'utf8'), els = [];
  for (const m of t.matchAll(/<section\b([^>]*)>\s*<header>\s*<h3[^>]*>([\s\S]*?)<\/h3>\s*(?:<span>([^<]*)<\/span>)?/g)) {
    if (!/\bclass="[^"]*\bspec\b/.test(m[1])) continue;
    const id = (m[1].match(/\bid="([^"]+)"/) || [])[1];
    if (!id) { problems.push(`${file}：元素格“${plain(m[2])}”没有 id，目录页链不过去`); continue; }
    els.push([id, plain(m[2]), plain(m[3] || '')]);
  }
  const n = (t.match(/<section\b[^>]*\bclass="[^"]*\bspec\b/g) || []).length;
  if (n !== els.length) problems.push(`${file}：有 ${n} 个元素格，只认出 ${els.length} 个标题（格子开头要是 <header><h3>中文</h3><span>English</span>）`);
  return els;
};

// pages.json 的一项 → 画卡片要用的精简记录，嵌在目录页里
export const record = (p, i, els) => ({
  no: i + 1, slug: p.slug, name: p.name, sum: p.summary.split('；下面')[0], alt: p.cover,
  els, acts: p.acts || [],
  sk: p.sketch ? [p.sketch.href, p.sketch.text] : null,
});

// 只用来搜索、不显示的字：完整介绍、一句话里“；下面”之后的部分、副封面的说明。
// 千页时它占数据的一半多，所以单独放进 search-data.js，第一次用搜索框时才加载
export const searchText = p => [plain(p.intro), p.summary.split('；下面').slice(1).join('；下面'), p.coverAlt].filter(Boolean).join(' ');
export const renderSearch = texts =>
  '// 由 tools/build.mjs 按 pages.json 生成，别手改。目录页第一次搜索时加载：第 n 页只用来搜索的字在第 n - 1 项\n'
  + `var CatalogSearch = ${JSON.stringify(texts)};\n`;

// 拼出整张目录页
export const renderIndex = ({ C, template, list, cfg, cssHref, jsHref }) => {
  const newest = [...list].reverse();
  const first = newest.slice(0, C.PER);
  const rest = list.length - first.length;
  const json = JSON.stringify({ ...cfg, list }).replace(/</g, '\\u003c');   // 页面里的 </script> 之类不会提前把数据截断
  const fill = {
    css: cssHref, js: jsHref, root: cfg.root,
    count: String(list.length), latest: pad(list.length), bar: C.bar(list.length),
    toc: C.toc(list, cfg),
    cards: first.map((w, i) => '    ' + C.card(w, cfg, i < 3)).join('\n'),   // 第一排在首屏，不懒加载
    rest: rest > 0 ? `  <noscript><p class="rest">更早的 ${rest} 页在<a href="#toc">目次</a>里。</p></noscript>` : '',
    data: json,
  };
  const out = template.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in fill)) throw new Error(`模板里有不认识的占位 ${m}`);
    return fill[k];
  });
  for (const k of Object.keys(fill)) if (!template.includes(`{{${k}}}`)) throw new Error(`模板里少了占位 {{${k}}}`);
  return out;
};

function main() {
  const argv = process.argv.slice(2);
  const opt = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : resolve(argv[i + 1]); };
  const checkOnly = argv.includes('--check');
  const here = dirname(fileURLToPath(import.meta.url));
  const root = opt('--root', join(here, '..'));
  const catalog = opt('--catalog', join(root, 'catalog'));
  const dataFile = opt('--data', join(catalog, 'pages.json'));
  const works = opt('--works', join(root, 'pages'));
  const outFile = opt('--out', join(root, 'index.html'));
  const pagesMode = (() => { const i = argv.indexOf('--pages'); return i < 0 ? 'write' : argv[i + 1]; })();
  if (!['write', 'check', 'skip'].includes(pagesMode)) { console.log('--pages 只能是 write、check、skip'); process.exit(2); }
  const show = f => posix(relative(root, f)) || f;

  const problems = [], notes = [], changed = [], stale = [];
  const write = (f, text, allowed = !checkOnly) => {
    const old = existsSync(f) ? readFileSync(f, 'utf8') : null;
    const eol = old && old.includes('\r\n') ? '\r\n' : '\n';
    text = text.replace(/\r?\n/g, eol);
    if (text === old) return;
    if (!allowed) { stale.push(show(f)); return; }
    changed.push(show(f));
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
  };

  // ---- pages.json 本身 ----
  const pages = JSON.parse(readFileSync(dataFile, 'utf8'));
  const seen = new Set();
  pages.forEach((p, i) => {
    for (const k of ['slug', 'name', 'intro', 'cover', 'coverAlt', 'summary']) if (!p[k]) problems.push(`pages.json 第 ${i + 1} 项缺 ${k}`);
    if (!/^[a-z][a-z0-9-]*$/.test(p.slug || '')) problems.push(`pages.json 第 ${i + 1} 项 slug 只能用小写字母、数字和连字符：${p.slug}`);
    if (seen.has(p.slug)) problems.push(`slug 重复：${p.slug}`);
    seen.add(p.slug);
    if (p.sketch && !existsSync(join(root, p.sketch.href.split('#')[0]))) problems.push(`${p.slug}：速写链接 ${p.sketch.href} 指向的文件不存在`);
  });
  if (pages.length > TOTAL) problems.push(`pages.json 有 ${pages.length} 项，超过 ${TOTAL} 页`);

  // ---- 目录页 ----
  const outDir = dirname(outFile);
  const C = loadCatalog(join(catalog, 'catalog.js'));
  const list = pages.map((p, i) => record(p, i, elementsOf(join(works, p.slug, 'index.html'), problems)));
  const hash = s => createHash('sha1').update(s).digest('hex').slice(0, 8);
  const ver = f => hash(readFileSync(f));   // 样式、脚本、搜索数据改了，网址跟着变，免得浏览器拿旧缓存配新页面
  const search = renderSearch(pages.map(searchText));
  write(join(outDir, 'catalog', 'search-data.js'), search);   // 生成物都跟着 --out 走：正式位置就是 catalog/ 里，预览时不碰仓库
  const cfg = { works: rel(outDir, works), root: rel(outDir, root), count: list.length, search: `catalog/search-data.js?v=${hash(search)}` };
  try {
    write(outFile, renderIndex({
      C, list, cfg,
      template: readFileSync(join(catalog, 'template.html'), 'utf8'),
      cssHref: `${rel(outDir, catalog)}catalog.css?v=${ver(join(catalog, 'catalog.css'))}`,
      jsHref: `${rel(outDir, catalog)}catalog.js?v=${ver(join(catalog, 'catalog.js'))}`,
    }));
  } catch (e) { problems.push(`${show(outFile)}：${e.message}`); }

  // ---- 每一页：页码、标题、回目录、封面 ----
  pages.forEach((p, i) => {
    const f = join(works, p.slug, 'index.html'), no = pad(i + 1);
    if (!existsSync(f)) { problems.push(`缺页面：${show(f)}`); return; }
    let t = readFileSync(f, 'utf8');
    if (pagesMode !== 'skip') {
      const folio = t.match(/一千零一页 · \d{3,4}/g) || [];
      if (folio.length !== 1) problems.push(`${show(f)}：右上角“一千零一页 · 页码”应该正好一处，现在 ${folio.length} 处`);
      t = t.replace(/一千零一页 · \d{3,4}/, `一千零一页 · ${no}`);
      t = t.replace(new RegExp(`\\d{3,4} · ${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=<)`, 'g'), `${no} · ${p.name}`);   // 页尾；早期几页没有
      write(f, t, pagesMode === 'write' && !checkOnly);
    }
    const title = (t.match(/<title>([^<]*)<\/title>/) || [])[1];
    if (title !== `${p.name} · 一千零一页`) problems.push(`${show(f)}：<title> 是“${title}”，应为“${p.name} · 一千零一页”`);
    const h1 = (t.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
    if (h1 && !plain(h1).includes(p.name)) problems.push(`${show(f)}：h1 里没有页名“${p.name}”`);   // 早期几页没有 h1
    const back = `${rel(join(works, p.slug), root)}index.html`;
    if (!t.includes(`href="${back}"`)) problems.push(`${show(f)}：没有回目录的链接 ${back}`);
    for (const c of ['cover.webp', 'cover-alt.webp']) if (!existsSync(join(works, p.slug, c))) problems.push(`缺封面：${show(join(works, p.slug, c))}`);
  });

  // 做好了却没登记的页：目录里看不到它
  for (const d of readdirSync(works)) {
    if (seen.has(d) || !statSync(join(works, d)).isDirectory()) continue;
    if (existsSync(join(works, d, 'index.html')) && existsSync(join(works, d, 'cover.webp'))) notes.push(`${show(join(works, d))} 有页面和封面，但 pages.json 里没有它`);
  }

  if (changed.length) console.log('已更新：' + changed.join('、'));
  if (stale.length) console.log('和 pages.json 不一致（没写）：' + stale.join('、'));
  if (notes.length) console.log('提示：\n  ' + notes.join('\n  '));
  if (problems.length) console.log('问题：\n  ' + problems.join('\n  '));
  if (!changed.length && !stale.length && !problems.length) console.log(`一共 ${pages.length} 页，都对得上`);
  process.exit(problems.length || stale.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
