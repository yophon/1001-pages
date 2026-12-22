// 查目录结构和站内链接。Node 18 以上，无依赖。
//   node tools/verify.mjs              增量：只重读改过的文件（记在系统临时目录的 1001-pages/ 下），全站引用每次都重新对
//   node tools/verify.mjs --full       不用缓存，全部重读
//   node tools/verify.mjs lake rain    只报和这几页有关的问题：它们自己的引用，以及别处指向它们的引用
// 查这几样：
//   1. catalog/pages.json：slug 的形状、重复、保留名；每项在 pages/<slug>/ 下有 index.html、cover.webp、cover-alt.webp
//      catalog/archive.json 的旧页同样查，在 archive/<slug>/ 下
//   2. 布局：根目录下不能再有作品目录 <slug>/ 或 <slug>.html；pages/、archive/ 下还没进目录的只提示（做到一半的页）
//   3. 站内引用：index.html、en/、pages/、archive/、sketchbook/ 里的 href、src、srcset、poster、CSS url()，脚本里 ../ 和 ./ 开头的字符串，
//      以及 catalog/pages.json 的 sketch.href（相对根目录）。都要是相对路径（双击打开和带前缀的线上网址都能用），
//      要指到具体文件（双击打开时目录不会自动打开 index.html），带 #id 的要在目标页里找得到这个 id
//   4. 每页至少有一个链接回到根目录的 index.html；旧页还要有一个回到旧页列表 archive/index.html，两种语言的旧页列表都要列出每一张旧页
//   5. 404.html 的旧网址跳转：在模拟的线上环境里按真实文件试 <前缀><slug>/、<slug>/index.html、<slug>.html 都跳到 pages/<slug>/，
//      换下来的页连同原来的 pages/<slug>/ 跳到 archive/<slug>/；//      不是真页、保留目录、跳过去又落回来的都不跳
// 有错以 1 退出；“提示”不算错。
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

export const RESERVED = ['pages', 'archive', 'catalog', 'sketchbook', 'tools', 'docs', 'en', 'index', '404'];
export const SLUG = /^[a-z][a-z0-9-]*$/;

// ---- 从一个 HTML 文件里取引用，带值在原文里的起止位置（迁移脚本按位置改写） ----
const blank = s => s.replace(/[^\n]/g, ' ');
export function scanHtml(t) {
  // 注释、<script>、<pre>、<textarea> 里的不当成标签属性
  const masked = t
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (_, a, b, c) => a + blank(b) + c)
    .replace(/(<(pre|textarea)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (_, a, _t, b, c) => a + blank(b) + c);
  const refs = [];
  const add = (v, at, how) => refs.push({ v, at, end: at + v.length, how });
  const urls = (css, base) => {
    for (const u of css.matchAll(/url\(\s*(['"]?)([^'")]+?)\1\s*\)/g)) add(u[2], base + u.index + u[0].indexOf(u[2], 4), 'css');
  };
  const tags = masked.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, b, c) => a + blank(b) + c);
  for (const tag of tags.matchAll(/<[a-zA-Z][^>]*>/g)) {
    for (const a of tag[0].matchAll(/\s(href|src|srcset|poster|data|action|formaction|xlink:href|background|style)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
      const v = a[2] ?? a[3] ?? a[4];
      const at = tag.index + a.index + a[0].length - (a[4] === undefined ? 1 : 0) - v.length;
      const name = a[1].toLowerCase();
      if (name === 'style') urls(v, at);
      else if (name === 'srcset') for (const c of v.matchAll(/(?:^|,)\s*([^\s,]+)/g)) add(c[1], at + c.index + c[0].indexOf(c[1]), 'srcset');
      else add(v, at, name);
    }
  }
  for (const s of masked.matchAll(/(<style\b[^>]*>)([\s\S]*?)<\/style>/gi)) urls(s[2].replace(/\/\*[\s\S]*?\*\//g, blank), s.index + s[1].length);
  // 脚本里明确是相对路径的字符串（../ 或 ./ 开头、不拼接）
  for (const s of t.matchAll(/(<script\b(?![^>]*\bsrc=)[^>]*>)([\s\S]*?)<\/script>/gi)) {
    const base = s.index + s[1].length, js = s[2].replace(/"(works|root)":"[^"]*"/g, m => /\bid="catalog-data"/.test(s[1]) ? blank(m) : m);   // 目录数据里这两项是拼链接用的前缀，不是链接
    for (const q of js.matchAll(/(['"`])(\.\.?\/[^'"`\s\\]*)\1/g)) if (!q[2].includes('${')) add(q[2], base + q.index + 1, 'js');
  }
  return refs.sort((a, b) => a.at - b.at);
}

export function idsOf(t) {
  const ids = new Set();
  for (const m of t.matchAll(/\s(?:id|name)\s*=\s*["']?([^"'\s>]+)/g)) if (!m[1].includes('${')) ids.add(m[1]);
  return ids;
}

export function classify(v) {
  const s = v.trim();
  if (!s) return 'empty';
  if (/\$\{|\{\{|['"`]\s*\+|\+\s*['"`]/.test(s)) return 'dynamic';
  if (s.startsWith('#')) return 'anchor';
  if (/^%23/i.test(s)) return 'skip';             // data: 里的 SVG 内部引用
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith('//')) return 'external';
  if (s.startsWith('/')) return 'rooted';
  return 'relative';
}

// fromFile、返回的 target 都是相对仓库根的 posix 路径
export function resolveRef(fromFile, v) {
  const m = v.trim().match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  let p = m[1];
  try { p = decodeURIComponent(p); } catch {}
  const target = p ? posix.normalize(posix.join(posix.dirname(fromFile), p)) : fromFile;
  return { path: m[1], query: m[2] || '', frag: m[3] ? m[3].slice(1) : '', target, dirLike: p === '' ? false : /(^|\/)(\.\.?)?$/.test(p) };
}

// ---- 主程序 ----
async function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const full = args.includes('--full');
  const only = args.filter(a => !a.startsWith('--'));
  const problems = [];   // { level: 'error' | 'warn', msg, about: [相对路径…] }
  const err = (msg, ...about) => problems.push({ level: 'error', msg, about });
  const warn = (msg, ...about) => problems.push({ level: 'warn', msg, about });
  const has = rel => existsSync(join(root, rel));
  const isFile = rel => { try { return statSync(join(root, rel)).isFile(); } catch { return false; } };
  const isDir = rel => { try { return statSync(join(root, rel)).isDirectory(); } catch { return false; } };

  // 1. 目录数据
  let catalogFile = 'catalog/pages.json';
  if (!has(catalogFile) && has('pages.json')) { warn('还在用根目录的 pages.json，应在 catalog/pages.json', 'pages.json'); catalogFile = 'pages.json'; }
  let pages = [];
  try { pages = JSON.parse(readFileSync(join(root, catalogFile), 'utf8')); } catch (e) { err(`读不了 ${catalogFile}：${e.message}`, catalogFile); }
  let olds = [];
  const oldFile = 'catalog/archive.json';
  try { olds = JSON.parse(readFileSync(join(root, oldFile), 'utf8')); } catch (e) { err(`读不了 ${oldFile}：${e.message}`, oldFile); }
  const slugs = new Set(), oldSlugs = new Set();
  // 每一项：来自哪个数据文件、在哪个目录、slug 收进哪一份
  const items = [...pages.map((p, i) => [p, i, catalogFile, 'pages', slugs]), ...olds.map((p, i) => [p, i, oldFile, 'archive', oldSlugs])];
  items.forEach(([p, i, catalogFile, dir, slugs]) => {
    const s = p.slug || '';
    if (!SLUG.test(s)) err(`${catalogFile} 第 ${i + 1} 项 slug 只能用小写字母开头的字母、数字、连字符：${s}`, s);
    if (RESERVED.includes(s)) err(`${catalogFile} 第 ${i + 1} 项 slug 和保留目录名重名：${s}`, s);
    if (slugs.has(s)) err(`slug 重复：${s}`, s);
    slugs.add(s);
    for (const f of ['index.html', 'cover.webp', 'cover-alt.webp']) if (!isFile(`${dir}/${s}/${f}`)) err(`缺 ${dir}/${s}/${f}`, `${dir}/${s}/${f}`);
  });

  // 2. 布局
  const KNOWN = new Set(['pages', 'archive', 'catalog', 'sketchbook', 'tools', 'docs', 'en', 'node_modules']);
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const n = e.name;
    if (n.startsWith('.')) continue;
    if (e.isDirectory()) {
      if (KNOWN.has(n)) continue;
      if (slugs.has(n)) { err(`根目录下还有旧位置的作品目录 ${n}/，应在 pages/${n}/`, n, `pages/${n}/`); continue; }
      const idx = join(root, n, 'index.html');
      if (existsSync(idx) && /一千零一页 · \d{3}/.test(readFileSync(idx, 'utf8'))) err(`根目录下的 ${n}/ 像是一页作品，应放进 pages/${n}/`, n, `pages/${n}/`);
    } else if (/\.html$/.test(n) && slugs.has(n.slice(0, -5))) err(`根目录下有旧式的 ${n}，作品应在 pages/${n.slice(0, -5)}/index.html`, n, `pages/${n.slice(0, -5)}/`);
  }
  const dirsIn = dir => isDir(dir) ? readdirSync(join(root, dir), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : [];
  const workDirs = [...dirsIn('pages').map(d => ['pages', d]), ...dirsIn('archive').map(d => ['archive', d])];
  for (const [dir, d] of workDirs) {
    const at = `${dir}/${d}/`;
    if (!(dir === 'pages' ? slugs : oldSlugs).has(d)) warn(`${at} 还没进 ${dir === 'pages' ? catalogFile : oldFile}（做到一半的页可以先不管）`, at);
    if (!isFile(`${at}index.html`)) err(`${at} 里没有 index.html`, at);
    if (RESERVED.includes(d) || !SLUG.test(d)) err(`${at} 目录名不能当 slug`, at);
  }

  // 3. 站内引用（增量：按修改时间和大小认缓存）
  const files = [];
  if (isFile('index.html')) files.push('index.html');
  const walk = dir => {
    if (!isDir(dir)) return;
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const r = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (r !== 'sketchbook/lib') walk(r); }
      else if (e.name.endsWith('.html')) files.push(r);
    }
  };
  walk('en'); walk('pages'); walk('archive'); walk('sketchbook');
  const self = readFileSync(fileURLToPath(import.meta.url));
  const version = createHash('sha1').update(self).digest('hex').slice(0, 12);
  const cachePath = join(tmpdir(), '1001-pages', `verify-cache-${createHash('sha1').update(root).digest('hex').slice(0, 8)}.json`);   // 每个检出各一份
  let cache = {};
  if (!full) try { const c = JSON.parse(readFileSync(cachePath, 'utf8')); if (c.version === version && c.root === root) cache = c.files; } catch {}
  const info = {};
  let reread = 0;
  for (const f of files) {
    const st = statSync(join(root, f));
    const c = cache[f];
    if (c && c.m === st.mtimeMs && c.s === st.size) { info[f] = c; continue; }
    reread++;
    const t = readFileSync(join(root, f), 'utf8');
    const lines = [0];
    for (let i = t.indexOf('\n'); i !== -1; i = t.indexOf('\n', i + 1)) lines.push(i + 1);
    const lineOf = at => { let lo = 0, hi = lines.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lines[mid] <= at) lo = mid; else hi = mid - 1; } return lo + 1; };
    // 脚本里拼出来的作品路径（${slug}/cover.webp 之类）静态解析不了，记下来按位置粗查
    const dyn = [...t.matchAll(/([^\n`'"]{0,12})\$\{[^}`]+\}\/(?:index\.html|cover(?:-alt)?\.webp)/g)].map(m => ({ line: lineOf(m.index), pre: m[1], text: m[0].slice(m[1].length) }));
    info[f] = { m: st.mtimeMs, s: st.size, refs: scanHtml(t).map(r => ({ v: r.v, line: lineOf(r.at), how: r.how })), ids: [...idsOf(t)], dyn };
  }
  try { mkdirSync(dirname(cachePath), { recursive: true }); writeFileSync(cachePath, JSON.stringify({ version, root, files: info })); } catch {}

  const idCache = new Map();
  const idsFor = rel => {
    if (!idCache.has(rel)) idCache.set(rel, info[rel] ? new Set(info[rel].ids) : isFile(rel) && rel.endsWith('.html') ? idsOf(readFileSync(join(root, rel), 'utf8')) : null);
    return idCache.get(rel);
  };
  let checked = 0;
  const checkRef = (from, line, v, how) => {
    const kind = classify(v);
    const at = `${from}:${line}`;
    if (kind === 'rooted') return err(`${at} 用了从根开始的路径 ${v}：双击打开和带前缀的网址都会错，改成相对路径`, from);
    if (kind === 'anchor') {
      if (how !== 'href') return;                    // CSS 里的 url(#滤镜) 之类多是脚本生成的 SVG，不算跳转
      const id = decodeURIComponent(v.slice(1));
      if (id && !idsFor(from)?.has(id)) warn(`${at} 本页找不到 #${id}（若是脚本生成的可以不管）`, from);
      return;
    }
    if (kind !== 'relative') return;
    checked++;
    const r = resolveRef(from, v);
    if (r.target.startsWith('..')) return err(`${at} ${v} 跑到仓库外面去了`, from);
    if (r.dirLike || isDir(r.target)) return err(`${at} ${v} 只写到目录：双击打开时不会自动打开 index.html，写全 …/index.html`, from, r.target);
    if (!isFile(r.target)) {
      if (how === 'js') return warn(`${at} 脚本里的 ${v} 指到不存在的 ${r.target}（若不是路径可以不管）`, from, r.target);
      return err(`${at} ${v} 指到不存在的 ${r.target}`, from, r.target);
    }
    if (r.frag && r.target.endsWith('.html')) {
      const id = decodeURIComponent(r.frag);
      if (!idsFor(r.target)?.has(id)) err(`${at} ${v}：${r.target} 里没有 id="${id}"`, from, r.target);
    }
  };
  for (const f of files) for (const r of info[f].refs) checkRef(f, r.line, r.v, r.how);
  // 根目录的页（目录页）用脚本拼作品路径时，前面要有 pages/
  for (const f of files) if (!f.includes('/')) for (const d of info[f].dyn || []) if (!/pages\/$/.test(d.pre)) warn(`${f}:${d.line} 脚本拼的 ${d.text} 前面没有 pages/，作品搬家后会找不到`, f);
  // 数据里的 sketch.href 是给根目录的目录页用的，按根目录解析
  items.forEach(([p, i, catalogFile, dir]) => {
    if (!p.sketch?.href) return;
    const r = resolveRef('index.html', p.sketch.href);
    const at = `${catalogFile} 第 ${i + 1} 项 sketch.href`;
    if (classify(p.sketch.href) !== 'relative') return err(`${at} ${p.sketch.href} 应是相对根目录的路径`, `${dir}/${p.slug}/`);
    if (!isFile(r.target)) return err(`${at} ${p.sketch.href} 指到不存在的 ${r.target}`, `${dir}/${p.slug}/`, r.target);
    if (r.frag && !idsFor(r.target)?.has(decodeURIComponent(r.frag))) err(`${at} ${p.sketch.href}：${r.target} 里没有 id="${r.frag}"`, `${dir}/${p.slug}/`, r.target);
  });

  // 4. 回目录
  const links = (f, target) => info[f].refs.some(r => classify(r.v) === 'relative' && resolveRef(f, r.v).target === target);
  for (const [dir, d] of workDirs) {
    const f = `${dir}/${d}/index.html`;
    if (!info[f]) continue;
    if (!links(f, 'index.html')) err(`${f} 没有回目录的链接（应是 ../../index.html）`, f);
    if (dir === 'archive' && !links(f, 'archive/index.html')) err(`${f} 没有回旧页列表的链接（应是 ../index.html）`, f);
  }
  for (const [f, home] of [['archive/index.html', 'index.html'], ['en/archive/index.html', 'en/index.html']]) {
    if (!info[f]) { err(`缺旧页列表 ${f}（跑一次 node tools/build.mjs）`, f); continue; }
    if (!links(f, home)) err(`${f} 没有回首页 ${home} 的链接`, f);
    if (info[home] && !links(home, f)) err(`${home} 没有到旧页列表 ${f} 的链接`, home);
    for (const s of oldSlugs) if (!links(f, `archive/${s}/index.html`)) err(`${f} 没列出旧页 ${s}`, f, `archive/${s}/`);
  }

  // 5. 404.html
  if (!isFile('404.html')) err('缺 404.html（旧网址靠它跳到新位置）', '404.html');
  else {
    const sample = [...slugs].filter(s => isFile(`pages/${s}/index.html`));
    const step = Math.max(1, Math.floor(sample.length / 30));
    const picked = only.length ? only.filter(s => slugs.has(s)) : sample.filter((s, i) => i % step === 0 || i === sample.length - 1 || oldSlugs.has(s));   // 新旧同名的每次都试
    // 换下来的页要是同名的新页还在 pages/ 里，旧网址就归新页
    const old = [...oldSlugs].filter(s => !slugs.has(s) && isFile(`archive/${s}/index.html`) && (!only.length || only.includes(s)));
    for (const m of await test404(root, picked, old)) err(`404.html：${m}`, '404.html', ...picked.map(s => `pages/${s}/`), ...old.map(s => `archive/${s}/`));
  }

  // 输出
  const mine = only.length ? problems.filter(p => p.about.some(a => only.some(s => a === s || a === `${s}.html` || ['pages', 'archive'].some(d => a === `${d}/${s}` || a.startsWith(`${d}/${s}/`))))) : problems;
  const errors = mine.filter(p => p.level === 'error'), warns = mine.filter(p => p.level === 'warn');
  // 一千页时一处模板错会刷出几千行：只列前 30 条，再按文件汇总
  const list = (title, ps) => {
    if (!ps.length) return;
    console.log(`${title}：\n  ` + ps.slice(0, 30).map(p => p.msg).join('\n  '));
    if (ps.length > 30) {
      const by = new Map();
      for (const p of ps.slice(30)) { const k = p.msg.match(/^[^\s:：]+/)[0]; by.set(k, (by.get(k) || 0) + 1); }
      console.log(`  …另外 ${ps.length - 30} 条：` + [...by].map(([k, n]) => `${k} ${n}`).join('，'));
    }
  };
  list('提示', warns);
  list('问题', errors);
  const scope = only.length ? `（只看 ${only.join('、')}）` : '';
  console.log(`${errors.length ? '有 ' + errors.length + ' 处问题' : '没发现问题'}${scope}：${pages.length} 页、旧页 ${olds.length} 页，查了 ${files.length} 个文件（重读 ${reread} 个）、${checked} 条站内引用`);
  process.exit(errors.length ? 1 : 0);
}

// 把 404.html 里的脚本放进模拟的线上环境跑：fetch 按仓库里的真实文件回 200/404
export async function test404(root, slugs, olds = []) {
  const html = readFileSync(join(root, '404.html'), 'utf8');
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  const fails = new Map();   // 同一种错按页合并：/<slug>/ …（N 页）
  let cur = '';
  const fail = { push: m => { const k = cur ? m.split(`/${cur}`).join('/<slug>') : m; fails.set(k, (fails.get(k) || 0) + 1); } };
  const run = async (url, { prefix = '/', storage = {}, net = true, protocol = 'https:' } = {}) => {
    const u = new URL(url, 'https://yophon.github.io/1001-pages/');   // 只用来拆路径；用本站地址免得 scan.mjs 当外链
    const out = { replaced: null, fetched: [], home: null, maybe: null };
    const exists = href => {
      const p = new URL(href, u).pathname;
      if (!p.startsWith(prefix)) return false;
      const f = join(root, decodeURIComponent(p.slice(prefix.length)));
      try { return statSync(f).isFile(); } catch { return false; }
    };
    const el = id => ({ set href(v) { out[id] = v; }, parentNode: {} });
    const ctx = {
      location: { protocol, hostname: 'yophon.github.io', pathname: u.pathname, search: u.search, hash: u.hash, replace: v => { out.replaced = v; out.done = true; } },
      fetch: async (href, opts = {}) => {
        out.fetched.push({ href, opts });
        if (!net) throw new TypeError('Failed to fetch');
        const ok = exists(href);
        return { ok, status: ok ? 200 : 404 };
      },
      sessionStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
      document: { readyState: 'complete', documentElement: { classList: { remove() { out.done = true; } } }, getElementById: el, addEventListener() {} },
    };
    vm.runInNewContext(code, ctx, { timeout: 2000 });
    for (let i = 0; i < 200 && !out.done; i++) await new Promise(r => setImmediate(r));
    for (const f of out.fetched) if (f.opts.cache !== 'no-store' || !/[?&]_=\d+$/.test(f.href)) fail.push(`${url} 去确认时没绕开缓存：${f.href}`);
    return out;
  };
  const expect = (label, got, want) => { if (got !== want) fail.push(`${label}：应为 ${want ?? '不跳'}，实际 ${got ?? '不跳'}`); };
  for (const prefix of ['/1001-pages/', '/']) {
    const o = { prefix };
    for (const s of slugs) {
      cur = s;
      for (const old of [`${s}/`, s, `${s}/index.html`, `${s}.html`]) {
        const r = await run(`${prefix}${old}?q=1&x=%E4%B8%AD#spec`, o);
        expect(`${prefix}${old}`, r.replaced, `${prefix}pages/${s}/?q=1&x=%E4%B8%AD#spec`);
      }
      expect(`${prefix}pages/${s}/（新网址被缓存成 404）`, (await run(`${prefix}pages/${s}/?q=1#a`, o)).replaced, `${prefix}pages/${s}/index.html?q=1#a`);
      expect(`${prefix}pages/${s}/index.html 落到 404`, (await run(`${prefix}pages/${s}/index.html`, o)).replaced, null);
      const st = { '1001-pages:404': JSON.stringify({ path: `${prefix}pages/${s}/`, n: 2, t: Date.now() }) };
      expect(`${prefix}pages/${s}/ 第三次落回`, (await run(`${prefix}pages/${s}/`, { ...o, storage: st })).replaced, null);
      const down = await run(`${prefix}${s}/#x`, { ...o, net: false });
      expect(`${prefix}${s}/ 断网`, down.replaced, null);
      expect(`${prefix}${s}/ 断网时的手动链接`, down.maybe, `${prefix}pages/${s}/#x`);
    }
    for (const s of olds) {
      cur = s;
      const at = `${prefix}archive/${s}/`;
      for (const old of [`${s}/`, s, `${s}/index.html`, `${s}.html`, `pages/${s}/`, `pages/${s}`, `pages/${s}/index.html`])
        expect(`${prefix}${old}（旧页）`, (await run(`${prefix}${old}?q=1&x=%E4%B8%AD#spec`, o)).replaced, `${at}?q=1&x=%E4%B8%AD#spec`);
      expect(`${at}（新网址被缓存成 404）`, (await run(`${at}?q=1#a`, o)).replaced, `${at}index.html?q=1#a`);
      expect(`${at}index.html 落到 404`, (await run(`${at}index.html`, o)).replaced, null);
      const storage = {};
      await run(`${prefix}${s}/`, { ...o, storage });
      expect(`${prefix}${s}/ 跳后再落回 archive/${s}/`, (await run(at, { ...o, storage })).replaced, `${at}index.html`);
      expect(`${prefix}${s}/ 第二跳再落回`, (await run(`${at}index.html`, { ...o, storage })).replaced, null);
    }
    cur = '';
    // 链式：旧网址 → pages/<s>/（假设被缓存成 404）→ pages/<s>/index.html，共两跳，存的跳数要能接上
    if (slugs[0]) {
      const s = slugs[0], storage = {};
      await run(`${prefix}${s}/`, { ...o, storage });
      expect(`${prefix}${s}/ 跳后再落回 pages/${s}/`, (await run(`${prefix}pages/${s}/`, { ...o, storage })).replaced, `${prefix}pages/${s}/index.html`);
      expect(`${prefix}${s}/ 第二跳再落回`, (await run(`${prefix}pages/${s}/index.html`, { ...o, storage })).replaced, null);
    }
    for (const bad of ['no-such-page-zz/', 'no-such-page-zz.html', 'No-Caps/', '9lives/', 'pages/', 'archive/', 'catalog/', 'sketchbook/no-such.html', 'tools/', 'a/b/c/', 'pages/no-such-page-zz/', 'pages/no-such-page-zz/index.html', 'archive/no-such-page-zz/']) {
      const r = await run(`${prefix}${bad}`, o);
      expect(`${prefix}${bad}`, r.replaced, null);
      if (isFileSync(root, 'catalog/pages.json')) expect(`${prefix}${bad} 的回目录`, r.home, prefix);
    }
  }
  const local = await run('/D:/x/404.html', { protocol: 'file:' });
  expect('本地打开时的回目录', local.home, 'index.html');
  if (local.fetched.length) fail.push('本地打开时不该发请求');
  return [...fails].map(([m, n]) => n > 1 ? `${m}（${n} 处）` : m);
}
const isFileSync = (root, rel) => { try { return statSync(join(root, rel)).isFile(); } catch { return false; } };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
