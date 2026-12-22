// 一千零一页的目录生成和检查。Node 18 以上，无依赖。
//
//   node tools/build.mjs            按 catalog/pages.json 生成中文目录 index.html、英文目录 en/index.html 和 catalog/search-data.js，改对各页页码，
//                                   按 catalog/archive.json 生成旧页列表 archive/index.html、en/archive/index.html，再检查
//   node tools/build.mjs --check    只检查，不写文件；有不一致就列出来并以 1 退出
//
// 路径默认是仓库里的正式位置，预览或整合时可以换：
//   --root <目录>      站点根，默认 tools/ 的上一级。速写本等站内链接、各页“回目录”的链接都以它为准
//   --data <文件>      页面数据，默认 <root>/catalog/pages.json
//   --catalog <目录>   模板 template.html、样式 catalog.css、脚本 catalog.js，默认 <root>/catalog
//   --works <目录>     各页所在：<works>/<slug>/index.html，默认 <root>/pages
//   --old <目录>       旧页所在：<old>/<slug>/index.html，默认 <root>/archive；旧页的数据是 <catalog>/archive.json
//   --out <文件>       生成的目录页，默认 <root>/index.html，英文版在它旁边的 en/index.html；搜索数据生成在它旁边的 catalog/search-data.js。旧页列表生成在它旁边的 archive/、en/archive/。页面里的相对链接都按它的位置算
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
//   en         英文目录用的 { name, summary }：页名最长 22 个字符，一句话最长 115 个。没有元素格的页再写 acts，有 sketch 的再写 sketch（链接文字）
//   shot       可选，tools/cover.mjs 拍这页封面的特殊拍法（网址参数、等待时间等），字段见 tools/README.md；build 不读它
// archive.json 是换下来的页（怎么换见 tools/README.md），字段和 pages.json 一样，多两个：was 原来的页码，retired 换下的日期（年-月-日）。
// 旧页不占页码、不算总数，不进首页的书口、搜索和目次，只列在旧页列表里，后换下的排前面。
// 书口用的缩略大图 catalog/sheet.webp 和 sheet.json 由 tools/sheet.mjs 生成；加了页、换了封面没重跑，这里会报出来。
// 卡片上的元素清单从各页的元素格（<section class="spec" id=…> 里的 h3 和英文小字）读出来，不用另外写。
//
// 受管区块：每页有两段由这里整段重写的 HTML，母本在 <catalog>/blocks/ 里，改样子只改母本再跑一次：
//   <!-- 1001:meta -->…<!-- /1001:meta -->   放在 <head> 里：分享链接时的标题、一句话、封面（og:*、twitter:card）
//   <!-- 1001:nav -->…<!-- /1001:nav -->     放在 <body> 开头：右上角回目录（带页码“一千零一页 · 042”）和 GitHub 两个入口；旧页没有页码，中间多一个“旧页”，回旧页列表
// 新页只要写上这两对空标记，跑一次就填好。母本里的 {{占位}} 见下面 blockData；{{#old}}…{{/old}} 只写进旧页，{{^old}}…{{/old}} 只写进有页码的页。
// 导航的样子归页面自己定的只有两处：<html> 上的 data-p1k（"light" 浅底深字或 "dark" 深底浅字，必写；可再加 " compact" 只留图标），
// 和页面样式里的 --p1k-top、--p1k-right、--p1k-left（导航和页面自己的控件撞了才挪）。

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve, relative, sep } from 'node:path';
import vm from 'node:vm';

const TOTAL = 1001;
export const SITE = 'https://yophon.github.io/1001-pages/';   // 线上网址，og:url、og:image 要写绝对地址
const pad = n => String(n).padStart(3, '0');
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
  for (const m of t.matchAll(/<section\b([^>]*)>\s*<header>\s*<h3[^>]*>([\s\S]*?)<\/h3>\s*(?:<span(?: class="(?:long|en)")?>([^<]*)<\/span>)?/g)) {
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
// aka 是另一种语言的页名，els 每项是 [id, 本语言的名字, 另一种语言的名字]：两种语言都搜得到
export const record = (p, i, els, cell, code = 'zh') => ({
  ...(code === 'en'
    ? { no: i + 1, slug: p.slug, name: p.en.name, aka: p.name, sum: p.en.summary, alt: p.en.name, els: els.map(([id, zh, en]) => [id, en || zh, zh]), acts: p.en.acts || [], sk: p.sketch ? [p.sketch.href, p.en.sketch] : null }
    : { no: i + 1, slug: p.slug, name: p.name, aka: p.en?.name || '', sum: p.summary.split('；下面')[0], alt: p.cover, els, acts: p.acts || [], sk: p.sketch ? [p.sketch.href, p.sketch.text] : null }),
  th: cell ? cell.slice(0, 2) : null,   // 在 sheet.webp 里第几格、大图没到时垫底的颜色
});

// 只用来搜索、不显示的字：完整介绍、一句话里“；下面”之后的部分、副封面的说明。
// 千页时它占数据的一半多，所以单独放进 search-data.js，第一次用搜索框时才加载
export const searchText = p => [plain(p.intro), p.summary.split('；下面').slice(1).join('；下面'), p.coverAlt].filter(Boolean).join(' ');
export const renderSearch = texts =>
  '// 由 tools/build.mjs 按 pages.json 生成，别手改。目录页第一次搜索时加载：第 n 页只用来搜索的字在第 n - 1 项\n'
  + `var CatalogSearch = ${JSON.stringify(texts)};\n`;

// ---- 受管区块 ----
export const BLOCKS = ['meta', 'nav'];
export const blockRe = k => new RegExp(`<!-- 1001:${k}\\b[\\s\\S]*?<!-- /1001:${k} -->`, 'g');
export const loadBlocks = dir => Object.fromEntries(BLOCKS.map(k => {
  const t = readFileSync(join(dir, `${k}.html`), 'utf8').replace(/\r\n/g, '\n').trim();
  if (!t.startsWith(`<!-- 1001:${k}`) || !t.endsWith(`<!-- /1001:${k} -->`)) throw new Error(`${k}.html 要以 <!-- 1001:${k} … --> 开头、<!-- /1001:${k} --> 结尾`);
  return [k, t];
}));
// 第 i 项的占位值；home 是这页回到站点根目录 index.html 的相对路径，path 是这页相对站点根的目录（pages/<slug>/）
// old 是旧页：没有页码，i 不用
export const blockData = (p, i, { home, path, old = false }) => ({
  old,
  nav: { no: old ? '' : pad(i + 1), home, en: JSON.stringify(p.en?.name || p.name).replace(/</g, '\\u003c') },
  meta: {
    title: attr(`${p.name} · 一千零一页`), desc: attr(p.summary.split('；下面')[0]), alt: attr(p.cover),
    url: attr(SITE + path), image: attr(`${SITE}${path}cover.webp`),
  },
});
const fillBlock = (tpl, data, old) => tpl.replace(/\{\{([#^])old\}\}([\s\S]*?)\{\{\/old\}\}/g, (_, k, s) => (k === '#') === old ? s : '').replace(/\{\{(\w+)\}\}/g, (m, k) => {
  if (!(k in data)) throw new Error(`区块母本里有不认识的占位 ${m}`);
  return data[k];
});
// 把页面里的区块按母本重写；problems 收集缺区块、重复、放错位置
export const syncBlocks = (t, blocks, data, where, problems) => {
  for (const k of BLOCKS) {
    const n = (t.match(blockRe(k)) || []).length;
    if (n !== 1) { problems.push(`${where}：<!-- 1001:${k} --> 区块应该正好一段，现在 ${n} 段`); continue; }
    t = t.replace(blockRe(k), () => fillBlock(blocks[k], data[k], !!data.old));
    const at = t.search(blockRe(k)), head = t.search(/<\/head>/i), body = t.search(/<body\b/i);
    if (k === 'meta' && !(head < 0 || at < head)) problems.push(`${where}：1001:meta 区块要放在 <head> 里`);
    if (k === 'nav' && !(body >= 0 && at > body)) problems.push(`${where}：1001:nav 区块要放在 <body> 里`);
  }
  return t;
};

// 拼出整张目录页
// 模板里的 {{占位}} 换成 fill 里的值，多了少了都报
const fillPage = (template, fill) => {
  const out = template.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in fill)) throw new Error(`模板里有不认识的占位 ${m}`);
    return fill[k];
  });
  for (const k of Object.keys(fill)) if (!template.includes(`{{${k}}}`)) throw new Error(`模板里少了占位 {{${k}}}`);
  return out;
};
const wordsOf = (strings, keys) => Object.fromEntries(keys.map(k => [k, attr(strings[k])]));

export const renderIndex = ({ C, template, list, cfg, cssHref, jsHref, strings }) => {
  const newest = [...list].reverse();
  const first = newest.slice(0, C.PER);
  const rest = list.length - first.length;
  const json = JSON.stringify({ ...cfg, list }).replace(/</g, '\\u003c');   // 页面里的 </script> 之类不会提前把数据截断
  const put = (k, n) => C.say({ t: strings }, k, n);
  const words = wordsOf(strings, ['lang', 'locale', 'path', 'ogImage', 'title', 'desc', 'tag', 'index', 'sketchbook', 'old', 'site', 'switch', 'switchLang', 'band', 'placeholder', 'searchLabel', 'sort', 'newest', 'oldest', 'prev', 'next', 'none', 'clear']);
  const fill = {
    ...words, code: cfg.lang, switchHref: `${cfg.root}${strings.switchPath}index.html`, oldHref: `${cfg.root}${strings.path}archive/index.html`,
    css: cssHref, js: jsHref, root: cfg.root,
    preload: cfg.sheet ? `<link rel="preload" as="image" type="image/webp" fetchpriority="high" href="${attr(cfg.sheet[0])}">\n` : '',   // 书口的缩略大图跟着网页一起下，不等脚本跑起来
    tally: put('tally', list.length), latest: pad(list.length),
    toc: C.toc(list, cfg),
    cards: first.map((w, i) => '    ' + C.card(w, cfg, i < 3)).join('\n'),   // 第一排在首屏，不懒加载
    rest: rest > 0 ? `  <noscript><p class="rest">${put('rest', rest)}</p></noscript>` : '',
    data: json,
  };
  return fillPage(template, fill);
};

// 旧页列表：卡片和首页是同一个，元素清单摊开。cfg 同 renderIndex
export const renderArchive = ({ C, template, list, cfg, cssHref, strings }) => {
  const mark = template.match(new RegExp(`<!-- mark:${cfg.lang} (<svg[\\s\\S]*?</svg>) -->`));   // 两种语言的标题字形都收在模板开头的注释里
  if (!mark) throw new Error(`模板里没有 ${cfg.lang} 的标题字形`);
  return fillPage(template.replace(/<!-- mark:\w+ [\s\S]*? -->\n/g, ''), {
    ...wordsOf(strings, ['lang', 'locale', 'path', 'ogImage', 'title', 'old', 'oldDesc', 'sketchbook', 'site', 'switch', 'switchLang']),
    code: cfg.lang, css: cssHref, root: cfg.root, mark: mark[1],
    home: `${cfg.root}${strings.path}index.html`, switchHref: `${cfg.root}${strings.switchPath}archive/index.html`,
    cards: [...list].reverse().map((w, i) => '    ' + C.card(w, cfg, i < 2).replace('<details class="more">', '<details class="more" open>')).join('\n'),
  });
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
  const oldWorks = opt('--old', join(root, 'archive'));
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
    // Windows 上文件正被别的进程（浏览器、杀毒）开着时，写入偶尔报 EBUSY/EPERM/UNKNOWN，等一下再试
    for (let i = 0; ; i++) {
      try { writeFileSync(f, text); break; }
      catch (e) { if (i >= 8 || !['EBUSY', 'EPERM', 'EACCES', 'UNKNOWN'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150 * (i + 1)); }
    }
  };

  // ---- pages.json 本身 ----
  const pages = JSON.parse(readFileSync(dataFile, 'utf8'));
  const olds = JSON.parse(readFileSync(join(catalog, 'archive.json'), 'utf8'));
  const long = (s, n) => [...(s || '')].length > n;
  const checkData = (p, i, seen, file) => {
    if (!p.en?.name || !p.en?.summary) problems.push(`${p.slug}：${file} 里缺英文的 en.name 或 en.summary`);
    else if (long(p.en.name, 22) || long(p.en.summary, 115)) problems.push(`${p.slug}：英文太长，卡片上会截断（页名最多 22 个字符，一句话最多 115 个）`);
    if (p.sketch && !p.en?.sketch) problems.push(`${p.slug}：有 sketch，缺英文的 en.sketch`);
    for (const k of ['slug', 'name', 'intro', 'cover', 'coverAlt', 'summary']) if (!p[k]) problems.push(`${file} 第 ${i + 1} 项缺 ${k}`);
    if (!/^[a-z][a-z0-9-]*$/.test(p.slug || '')) problems.push(`${file} 第 ${i + 1} 项 slug 只能用小写字母、数字和连字符：${p.slug}`);
    if (seen.has(p.slug)) problems.push(`slug 重复：${p.slug}`);
    seen.add(p.slug);
    if (p.sketch && !existsSync(join(root, p.sketch.href.split('#')[0]))) problems.push(`${p.slug}：速写链接 ${p.sketch.href} 指向的文件不存在`);
  };
  const seen = new Set(), seenOld = new Set();
  pages.forEach((p, i) => checkData(p, i, seen, 'pages.json'));
  olds.forEach((p, i) => {
    checkData(p, i, seenOld, 'archive.json');
    if (!(Number.isInteger(p.was) && p.was > 0)) problems.push(`${p.slug}：archive.json 里要写原来的页码 was`);
    if (!/^\d{4}-\d\d-\d\d$/.test(p.retired || '')) problems.push(`${p.slug}：archive.json 里换下的日期 retired 要写成 年-月-日`);
  });
  if (pages.length > TOTAL) problems.push(`pages.json 有 ${pages.length} 项，超过 ${TOTAL} 页`);

  // ---- 目录页 ----
  const outDir = dirname(outFile);
  const C = loadCatalog(join(catalog, 'catalog.js'));
  const hash = s => createHash('sha1').update(s).digest('hex').slice(0, 8);
  const sheetFile = join(catalog, 'sheet.json');
  const sheet = existsSync(sheetFile) ? JSON.parse(readFileSync(sheetFile, 'utf8')) : { cells: {} };
  const old = pages.filter(p => { const c = join(works, p.slug, 'cover.webp'); return existsSync(c) && sheet.cells[p.slug]?.[2] !== hash(readFileSync(c)); }).map(p => p.slug);
  if (old.length) problems.push(`书口的缩略大图旧了（${old.join('、')}），跑一次 node tools/sheet.mjs`);
  const readEls = (list, dir) => list.map(p => {
    const els = elementsOf(join(dir, p.slug, 'index.html'), problems);
    const bare = els.filter(e => !e[2]).map(e => e[0]);
    if (bare.length) problems.push(`${p.slug}：元素格 ${bare.join('、')} 缺英文名（<h3>中文</h3><span>English</span>）`);
    if (!els.length && (p.en?.acts || []).length !== (p.acts || []).length) problems.push(`${p.slug}：没有元素格，要在 en.acts 里写上和 acts 一样多条的英文玩法`);
    return els;
  });
  const els = readEls(pages, works), oldEls = readEls(olds, oldWorks);
  const ver = f => hash(readFileSync(f));   // 样式、脚本、搜索数据改了，网址跟着变，免得浏览器拿旧缓存配新页面
  const search = renderSearch(pages.map(searchText));
  write(join(outDir, 'catalog', 'search-data.js'), search);   // 生成物都跟着 --out 走：正式位置就是 catalog/ 里，预览时不碰仓库
  const strings = JSON.parse(readFileSync(join(catalog, 'strings.json'), 'utf8'));
  const template = readFileSync(join(catalog, 'template.html'), 'utf8'), oldTemplate = readFileSync(join(catalog, 'archive.html'), 'utf8').replace(/\r\n/g, '\n');
  for (const code of ['zh', 'en']) try {
    const dir = join(outDir, strings[code].path), file = code === 'zh' ? outFile : join(dir, 'index.html');
    const list = pages.map((p, i) => record(p, i, els[i], sheet.cells[p.slug], code));
    const t = Object.fromEntries(['elements', 'acts', 'total', 'pages', 'etc', 'prev', 'next'].map(k => [k, strings[code][k]]));   // 脚本里要用的字
    const cfg = {
      lang: code, works: rel(dir, works), root: rel(dir, root), count: list.length, t,
      sheet: sheet.w ? [`${rel(dir, catalog)}sheet.webp?v=${ver(join(catalog, 'sheet.webp'))}`, sheet.w, sheet.h, sheet.cols] : null,
      search: code === 'zh' ? `catalog/search-data.js?v=${hash(search)}` : null,   // 完整介绍只有中文，英文版不加载
    };
    write(file, renderIndex({
      C, list, cfg, template, strings: strings[code],
      cssHref: `${rel(dir, catalog)}catalog.css?v=${ver(join(catalog, 'catalog.css'))}`,
      jsHref: `${rel(dir, catalog)}catalog.js?v=${ver(join(catalog, 'catalog.js'))}`,
    }));
    // 旧页列表
    const oldDir = join(dir, 'archive');
    write(join(oldDir, 'index.html'), renderArchive({
      C, template: oldTemplate, strings: strings[code], cssHref: `${rel(oldDir, catalog)}catalog.css?v=${ver(join(catalog, 'catalog.css'))}`,
      list: olds.map((p, i) => ({ ...record(p, p.was - 1, oldEls[i], null, code), when: p.retired })),
      cfg: { lang: code, works: rel(oldDir, oldWorks), root: rel(oldDir, root), t },
    }));
  } catch (e) { problems.push(`${code === 'zh' ? '' : '英文'}目录页：${e.message}`); }

  // ---- 每一页：受管区块（含右上角页码）、页尾页码、标题、回目录、封面 ----
  let blocks = null;
  try { blocks = loadBlocks(join(catalog, 'blocks')); } catch (e) { problems.push(`${show(join(catalog, 'blocks'))}：${e.message}`); }
  const checkPage = (p, i, dir, old) => {
    const f = join(dir, p.slug, 'index.html'), no = old ? '旧页' : pad(i + 1);
    if (!existsSync(f)) { problems.push(`缺页面：${show(f)}`); return; }
    let t = readFileSync(f, 'utf8');
    const back = `${rel(join(dir, p.slug), root)}index.html`;
    if (pagesMode !== 'skip') {
      if (blocks) {
        try { t = syncBlocks(t, blocks, blockData(p, i, { home: back, path: rel(root, join(dir, p.slug)), old }), show(f), problems); }
        catch (e) { problems.push(`${show(f)}：${e.message}`); }
      }
      const tone = ((t.match(/<html\b[^>]*>/) || [''])[0].match(/\sdata-p1k="([^"]*)"/) || [])[1];
      if (!/^(light|dark)( compact)?$/.test(tone ?? '')) problems.push(`${show(f)}：<html> 上要写 data-p1k="light" 或 "dark"（导航压在浅底还是深底上），需要时再加 compact，现在是 ${tone === undefined ? '没写' : `“${tone}”`}`);
      const folio = t.match(/一千零一页 · \d{3,4}/g) || [];
      if (folio.length !== (old ? 0 : 1)) problems.push(`${show(f)}：“一千零一页 · 页码”应该${old ? '不出现（旧页没有页码）' : '只在导航区块里出现一次'}，现在 ${folio.length} 处`);
      t = t.replace(new RegExp(`(?:\\d{3,4}|旧页) · ${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=<)`, 'g'), `${no} · ${p.name}`);   // 页尾；早期几页没有
      write(f, t, pagesMode === 'write' && !checkOnly);
    }
    const title = (t.match(/<title>([^<]*)<\/title>/) || [])[1];
    if (title !== `${p.name} · 一千零一页`) problems.push(`${show(f)}：<title> 是“${title}”，应为“${p.name} · 一千零一页”`);
    const h1 = (t.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
    if (h1 && !plain(h1).includes(p.name)) problems.push(`${show(f)}：h1 里没有页名“${p.name}”`);   // 早期几页没有 h1
    if (!t.includes(`href="${back}"`)) problems.push(`${show(f)}：没有回目录的链接 ${back}`);
    for (const c of ['cover.webp', 'cover-alt.webp']) if (!existsSync(join(dir, p.slug, c))) problems.push(`缺封面：${show(join(dir, p.slug, c))}`);
  };
  pages.forEach((p, i) => checkPage(p, i, works, false));
  olds.forEach((p, i) => checkPage(p, i, oldWorks, true));

  // 做好了却没登记的页：目录里看不到它
  for (const [dir, known, file] of [[works, seen, 'pages.json'], [oldWorks, seenOld, 'archive.json']]) for (const d of existsSync(dir) ? readdirSync(dir) : []) {
    if (known.has(d) || !statSync(join(dir, d)).isDirectory()) continue;
    if (existsSync(join(dir, d, 'index.html')) && existsSync(join(dir, d, 'cover.webp'))) notes.push(`${show(join(dir, d))} 有页面和封面，但 ${file} 里没有它`);
  }

  if (changed.length) console.log('已更新：' + changed.join('、'));
  if (stale.length) console.log('和 pages.json、archive.json 或区块母本不一致（没写）：' + stale.join('、'));
  if (notes.length) console.log('提示：\n  ' + notes.join('\n  '));
  if (problems.length) console.log('问题：\n  ' + problems.join('\n  '));
  if (!changed.length && !stale.length && !problems.length) console.log(`一共 ${pages.length} 页，旧页 ${olds.length} 页，都对得上`);
  process.exit(problems.length || stale.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
