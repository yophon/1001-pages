// 一千零一页的生成和检查。Node 18 以上，无依赖。
//
//   node tools/build.mjs           按 pages.json 生成，再检查
//   node tools/build.mjs --check   只检查，不写文件；有不一致就列出来并以 1 退出
//
// pages.json 是目录的唯一数据源，页码就是它在数组里的位置（第一项是 001）。调顺序只要挪 pages.json 里的项。
// 脚本做这几件事：
//   1. 重写 index.html 里 <!-- pages:start --> 和 <!-- pages:end --> 之间的卡片，以及右上角的页数。
//      卡片上的元素清单是从各页的元素格（<section class="spec" id=…> 里的 h3 和英文小字）读出来的，不用另外写
//   2. 重写 README.md 里同样两个标记之间的目录表
//   3. 把每页 <slug>/index.html 右上角的“一千零一页 · 001”和页尾的“001 · 名字”改成现在的页码
//   4. 检查每页：<title>、h1（有的话）里是这页的名字，回目录的链接、两张封面都在
//
// pages.json 每项的字段：
//   slug       目录名，也是网址：<slug>/index.html，线上 https://yophon.github.io/1001-pages/<slug>/
//   name       页名，和页面里的 h1、<title> 一致
//   intro      这页的完整介绍，目录页不显示，只用来搜索
//   acts       这页能怎么玩的几个短语；没有元素库的页，卡片上显示这些
//   sketch     可选，{ href, text }：这页从速写本哪一节来
//   cover      <slug>/cover.webp 的 alt；coverAlt 是悬停换上的 <slug>/cover-alt.webp 的 alt
//   summary    README 目录表里“是什么”那一栏，Markdown。目录页卡片上的一句话取它“；下面”之前的部分

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://yophon.github.io/1001-pages/';
const checkOnly = process.argv.includes('--check');
const pages = JSON.parse(readFileSync(join(root, 'pages.json'), 'utf8'));
const no = i => String(i + 1).padStart(3, '0');
const problems = [];
const changed = [];

// 读写都保留文件原来的换行符
const read = f => readFileSync(join(root, f), 'utf8');
const write = (f, text) => {
  const old = read(f), eol = old.includes('\r\n') ? '\r\n' : '\n';
  text = text.replace(/\r?\n/g, eol);
  if (text === old) return;
  changed.push(f);
  if (!checkOnly) writeFileSync(join(root, f), text);
};
const between = (f, text, body) => {
  const m = text.match(/([^\n]*<!-- pages:start\b[^\n]*\n)([\s\S]*?)(\n[^\n]*<!-- pages:end -->)/);
  if (!m) { problems.push(`${f}：找不到 <!-- pages:start --> / <!-- pages:end -->`); return text; }
  return text.replace(m[0], () => m[1] + body + m[3]);
};

// ---- 检查 pages.json 本身 ----
const seen = new Set();
pages.forEach((p, i) => {
  for (const k of ['slug', 'name', 'intro', 'cover', 'coverAlt', 'summary']) if (!p[k]) problems.push(`pages.json 第 ${i + 1} 项缺 ${k}`);
  if (!/^[a-z][a-z0-9-]*$/.test(p.slug || '')) problems.push(`pages.json 第 ${i + 1} 项 slug 只能用小写字母、数字和连字符：${p.slug}`);
  if (seen.has(p.slug)) problems.push(`slug 重复：${p.slug}`);
  seen.add(p.slug);
});

// ---- 每页的元素格 ----
const plain = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const attr = s => s.replace(/&(?!#?\w+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const elementsOf = p => {
  const f = `${p.slug}/index.html`;
  if (!existsSync(join(root, f))) return [];
  const t = read(f), els = [];
  for (const m of t.matchAll(/<section\b([^>]*)>\s*<header>\s*<h3[^>]*>([\s\S]*?)<\/h3>\s*(?:<span>([^<]*)<\/span>)?/g)) {
    if (!/\bclass="[^"]*\bspec\b/.test(m[1])) continue;
    const id = (m[1].match(/\bid="([^"]+)"/) || [])[1];
    if (!id) { problems.push(`${f}：元素格“${plain(m[2])}”没有 id，目录页链不过去`); continue; }
    els.push({ id, zh: plain(m[2]), en: (m[3] || '').trim() });
  }
  const n = (t.match(/<section\b[^>]*\bclass="[^"]*\bspec\b/g) || []).length;
  if (n !== els.length) problems.push(`${f}：有 ${n} 个元素格，只认出 ${els.length} 个标题（格子开头要是 <header><h3>中文</h3><span>English</span>）`);
  return els;
};

// ---- 1. 目录页 ----
const card = (p, i) => {
  const els = elementsOf(p);
  const q = [p.name, plain(p.intro), p.summary, ...(p.acts || []), ...els.flatMap(e => [e.zh, e.en])].join(' ');
  const lines = [
    `    <li class="card" data-no="${no(i)}" data-slug="${p.slug}" data-q="${attr(q)}">`,
    // 第一排的封面在首屏，不懒加载
    `      <div class="cover"><img src="${p.slug}/cover.webp" alt="${p.cover}"${i < 3 ? '' : ' loading="lazy"'}><img class="b" src="${p.slug}/cover-alt.webp" alt="${p.coverAlt}" loading="lazy"></div>`,
    `      <div class="meta"><span class="no">${no(i)}</span><h2><a href="${p.slug}/index.html">${p.name}</a></h2>${els.length ? `<span class="n">${els.length} 个元素</span>` : ''}</div>`,
    `      <p class="sum">${p.summary.split('；下面')[0]}</p>`,
    els.length
      ? `      <ul class="els">${els.map(e => `<li><a href="${p.slug}/index.html#${e.id}"${e.en ? ` data-en="${attr(e.en)}"` : ''}>${e.zh}</a></li>`).join('')}</ul>`
      : `      <ul class="acts">${(p.acts || []).map(a => `<li>${a}</li>`).join('')}</ul>`,
    ...(p.sketch ? [`      <a class="sketch" href="${p.sketch.href}">${p.sketch.text}</a>`] : []),
    '    </li>',
  ];
  return lines.join('\n');
};
{
  let t = read('index.html');
  t = between('index.html', t, pages.map(card).join('\n'));
  const n = pages.length;
  const count = `<div class="count" aria-label="写到第 ${n} 页，共 1001 页"><b>${no(n - 1)}</b>/ 1001</div>`;
  if (!/<div class="count"[^>]*>.*?<\/div>/.test(t)) problems.push('index.html：找不到页数 <div class="count">');
  t = t.replace(/<div class="count"[^>]*>.*?<\/div>/, count);
  write('index.html', t);
}

// ---- 2. README 目录表 ----
{
  const rows = pages.map((p, i) => `| ${no(i)} | [${p.name}](${SITE}${p.slug}/) | ${p.summary} |`);
  write('README.md', between('README.md', read('README.md'), ['| 页 | 名字 | 是什么 |', '| --- | --- | --- |', ...rows].join('\n')));
}

// ---- 3、4. 每一页 ----
pages.forEach((p, i) => {
  const f = `${p.slug}/index.html`;
  if (!existsSync(join(root, f))) { problems.push(`缺页面：${f}`); return; }
  let t = read(f);
  const folio = t.match(/一千零一页 · \d{3}/g) || [];
  if (folio.length !== 1) problems.push(`${f}：右上角“一千零一页 · 页码”应该正好一处，现在 ${folio.length} 处`);
  t = t.replace(/一千零一页 · \d{3}/, `一千零一页 · ${no(i)}`);
  t = t.replace(new RegExp(`\\d{3} · ${p.name}(?=<)`, 'g'), `${no(i)} · ${p.name}`);   // 页尾；早期几页没有
  write(f, t);
  const title = (t.match(/<title>([^<]*)<\/title>/) || [])[1];
  if (title !== `${p.name} · 一千零一页`) problems.push(`${f}：<title> 是“${title}”，应为“${p.name} · 一千零一页”`);
  const h1 = (t.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1];
  if (h1 && !h1.replace(/<[^>]+>/g, '').includes(p.name)) problems.push(`${f}：h1 里没有页名“${p.name}”`);   // 早期几页没有 h1
  if (!t.includes('href="../index.html"')) problems.push(`${f}：没有回目录的链接 ../index.html`);
  for (const c of ['cover.webp', 'cover-alt.webp']) if (!existsSync(join(root, p.slug, c))) problems.push(`缺封面：${p.slug}/${c}`);
});

if (changed.length) console.log((checkOnly ? '和 pages.json 不一致：' : '已更新：') + changed.join('、'));
if (problems.length) console.log('问题：\n  ' + problems.join('\n  '));
if (!changed.length && !problems.length) console.log(`一共 ${pages.length} 页，都对得上`);
process.exit(problems.length || (checkOnly && changed.length) ? 1 : 0);
