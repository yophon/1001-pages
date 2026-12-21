// 一千零一页 · 目录脚本。
// 上半截是纯函数，只拼 HTML：tools/build.mjs 生成静态目录时也用它，所以静态的和脚本画的卡片是同一个样子。
// 下半截只在浏览器里跑：搜索、排序、翻页、目次、悬停副封面、网址状态和键盘。不开脚本时，最新一组卡片和目次照样能看、能点。
var Catalog = (() => {
  const PER = 24;          // 一组几页：1、2、3、4 列都排得满
  const TOTAL = 1001;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const pad = n => String(n).padStart(3, '0');
  const href = (cfg, w, id) => `${cfg.works}${w.slug}/index.html${id ? '#' + esc(id) : ''}`;

  // 一页的卡片。w 是 build.mjs 给的精简记录，cfg 里有 works（各页目录的前缀）、root（站点根的前缀）、count（写到第几页）
  const card = (w, cfg, eager = false) => {
    const url = href(cfg, w), dir = `${cfg.works}${w.slug}/`;
    const sk = w.sk ? `<a class="sk" href="${esc(cfg.root + w.sk[0])}">${esc(w.sk[1])}</a>` : '';
    const more = w.els.length
      ? `<details class="more"><summary>${w.els.length} 个元素</summary><ul class="els">${w.els.map(e => `<li><a href="${href(cfg, w, e[0])}">${esc(e[1])}</a></li>`).join('')}</ul>${sk}</details>`
      : w.acts.length
        ? `<details class="more"><summary>玩法</summary><ul class="els acts">${w.acts.map(a => `<li>${esc(a)}</li>`).join('')}</ul>${sk}</details>`
        : '';
    return `<li class="w${w.no === cfg.count ? ' is-new' : ''}" data-no="${w.no}">`
      + `<a class="cv" href="${url}" tabindex="-1" aria-hidden="true" data-alt="${dir}cover-alt.webp">`
      + `<img src="${dir}cover.webp" alt="${esc(w.alt)}" width="784" height="353" decoding="async"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}></a>`
      + `<div class="cap"><h2><a href="${url}"><span class="no">${pad(w.no)}</span><span class="nm">${esc(w.name)}</span></a></h2>`
      + `<p class="sum">${esc(w.sum)}</p>${more}</div></li>`;
  };

  // 目次：按一百页一卷分组，从 001 往后排。不开脚本时这里是浏览全部页面的入口
  const toc = (list, cfg) => {
    const vols = [];
    for (const w of list) (vols[Math.ceil(w.no / 100) - 1] ||= []).push(w);
    return vols.map((ws, v) => ws && `<section class="vol"><h3>${pad(v * 100 + 1)}${v < 10 ? '–' + pad(v * 100 + 100) : ''}</h3><ol>${ws.map(w =>
      `<li><a href="${href(cfg, w)}"><span class="no">${pad(w.no)}</span>${esc(w.name)}</a></li>`).join('')}</ol></section>`).filter(Boolean).join('');
  };

  // 进度：一千零一页的缩略格。十卷，每卷一百页排成 10×10，最后一格是第 1001 页。
  // --r 是写满的行数、--c 是下一行已写的格数，样式按这两个数把格子涂上；最新一页（--x、--y）另用朱色标出
  const bar = count => Array.from({ length: 11 }, (_, v) => {
    if (v === 10) return `<i class="one">${count >= TOTAL ? '<b style="--x:0;--y:0"></b>' : ''}</i>`;
    const n = Math.max(0, Math.min(100, count - v * 100));
    if (!n) return '<i></i>';
    const k = count - v * 100 - 1;
    const latest = k < 100 ? `<b style="--x:${k % 10};--y:${Math.floor(k / 10)}"></b>` : '';
    return `<i style="--r:${Math.floor(n / 10)};--c:${n % 10}">${latest}</i>`;
  }).join('');

  return { PER, TOTAL, esc, pad, href, card, toc, bar };
})();

if (typeof document !== 'undefined') (() => {
  const C = Catalog, $ = (s, r = document) => r.querySelector(s), root = document.documentElement;
  const dataEl = $('#catalog-data');
  if (!dataEl) return;
  const cfg = JSON.parse(dataEl.textContent);
  const asc = cfg.list, byNo = new Map(asc.map(w => [w.no, w]));
  const norm = s => String(s).normalize('NFKC').toLowerCase();
  for (const w of asc) {
    w.hay = norm([w.name, w.slug, w.sum, w.alt, ...w.acts, ...w.els.flatMap(e => [e[1], e[2]])].join(' '));
    w.elHay = w.els.map(e => [norm(e[1]), norm(e[2])]);
    w.nameHay = norm(w.name);
  }
  // 完整介绍这些只用来搜索的字在另一个文件里，第一次碰搜索框才去拿；拿到之前先按页名、元素、一句话搜
  let fuller = false;
  const more = () => {
    if (fuller || !cfg.search) return;
    fuller = true;
    const s = document.createElement('script');
    s.src = cfg.search;
    s.onload = () => {
      const extra = window.CatalogSearch || [];
      for (const w of asc) if (extra[w.no - 1]) w.hay += ' ' + norm(extra[w.no - 1]);
      if (state.q.trim()) render();
    };
    document.head.append(s);
  };

  const grid = $('.grid'), wrap = $('.tools-wrap'), input = $('#q'), found = $('.found'), none = $('.none'), pager = $('.pager');
  const prev = $('.flip .prev'), next = $('.flip .next'), sortBtns = [...document.querySelectorAll('.sort button')];
  const index = $('#index'), cells = $('.cells');
  const tpl = document.createElement('template');
  const nodes = new Map();   // 页码 → 卡片；翻回来、改搜索词都用同一个节点，封面不重载
  for (const li of grid.children) nodes.set(+li.dataset.no, li);
  const nodeOf = w => {
    let li = nodes.get(w.no);
    if (!li) { tpl.innerHTML = C.card(w, cfg); li = tpl.content.firstElementChild; nodes.set(w.no, li); }
    return li;
  };

  // ---- 状态：搜索词、排序、第几组，都记在网址里 ----
  const state = { q: '', sort: 'new', p: 1 };
  const read = () => {
    const u = new URLSearchParams(location.search);
    state.q = u.get('q') || '';
    state.sort = u.get('sort') === 'old' ? 'old' : 'new';
    state.p = Math.max(1, parseInt(u.get('p'), 10) || 1);
  };
  const url = (s = state, hash = location.hash) => {
    const u = new URLSearchParams();
    if (s.q.trim()) u.set('q', s.q.trim());
    if (s.sort === 'old') u.set('sort', 'old');
    if (s.p > 1) u.set('p', s.p);
    const t = u.toString();
    return location.pathname + (t ? '?' + t : '') + hash;
  };

  // ---- 搜索：页名、页码、介绍、玩法、元素的中英文名；空格隔开的几个词都要对上 ----
  const termsOf = q => norm(q).split(/\s+/).filter(Boolean);
  const reOf = ts => ts.length ? new RegExp(`(${ts.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi') : null;
  const marked = (text, re) => re ? text.split(re).map((s, i) => i % 2 ? `<mark>${C.esc(s)}</mark>` : C.esc(s)).join('') : C.esc(text);
  const search = () => {
    const ts = termsOf(state.q), order = state.sort === 'new' ? [...asc].reverse() : asc;
    if (!ts.length) return { ts, list: order.map(w => ({ w, hits: [] })) };
    const list = [];
    for (const w of order) {
      let num = false;
      const ok = ts.every(t => (/^\d{1,4}$/.test(t) && +t === w.no && (num = true)) || w.hay.includes(t));
      if (!ok) continue;
      const hits = w.elHay.flatMap(([zh, en], i) => ts.some(t => zh.includes(t) || en.includes(t)) ? [i] : []);
      list.push({ w, hits, num, score: (num ? 4 : 0) + (ts.some(t => w.nameHay.includes(t)) ? 2 : 0) + (hits.length ? 1 : 0) });
    }
    list.sort((a, b) => b.score - a.score);   // 页码、页名、元素对上的排前面；同一档里保持当前排序
    return { ts, list };
  };

  // 把这次的搜索结果画到一张卡片上：描出搜到的字，列出搜到的元素，直接链到那一格
  const paint = (li, r, ts, re) => {
    const key = ts.join(' ');
    if (li._key === key) return li;
    li._key = key;
    const w = r.w;
    li.querySelector('.nm').innerHTML = marked(w.name, re);
    li.querySelector('.sum').innerHTML = marked(w.sum, re);
    li.querySelector('.no').classList.toggle('hit', !!r.num);
    let hits = li.querySelector('.hits');
    if (r.hits.length) {
      if (!hits) { hits = document.createElement('p'); hits.className = 'hits'; li.querySelector('.sum').after(hits); }
      const shown = r.hits.slice(0, 6);
      hits.innerHTML = shown.map(i => {
        const [id, zh, en] = w.els[i], zhHit = ts.some(t => w.elHay[i][0].includes(t));
        return `<a href="${C.href(cfg, w, id)}">${marked(zh, re)}${!zhHit && en ? ` <span class="en">${marked(en, re)}</span>` : ''}</a>`;
      }).join('') + (r.hits.length > shown.length ? `<span class="etc">等 ${r.hits.length} 个</span>` : '');
    } else if (hits) hits.remove();
    return li;
  };

  // ---- 画一组 ----
  let last = { list: [], ts: [], pages: 1 };
  const narrow = matchMedia('(max-width: 639px)');
  narrow.addEventListener('change', () => render());
  const range = (list, k) => {
    const a = list[(k - 1) * C.PER].w.no, b = list[Math.min(k * C.PER, list.length) - 1].w.no;
    return a === b ? C.pad(a) : `${C.pad(a)}–${C.pad(b)}`;
  };
  const render = () => {
    const { ts, list } = search(), re = reOf(ts);
    const pages = Math.max(1, Math.ceil(list.length / C.PER));
    state.p = Math.min(state.p, pages);
    last = { list, ts, pages };
    const frag = document.createDocumentFragment();
    for (const r of list.slice((state.p - 1) * C.PER, state.p * C.PER)) frag.append(paint(nodeOf(r.w), r, ts, re));
    grid.replaceChildren(frag);

    const els = list.reduce((n, r) => n + r.hits.length, 0);
    found.textContent = !ts.length
      ? (pages > 1 ? `${range(list, state.p)} · 共 ${asc.length} 页` : `共 ${asc.length} 页`)
      : list.length ? `${list.length} 页${els ? ` · ${els} 个元素` : ''}` : '';
    none.hidden = list.length > 0;
    prev.disabled = state.p <= 1; next.disabled = state.p >= pages;
    prev.parentElement.hidden = pages < 2;

    // 底下的翻页：每组用它首尾两页的页码当名字；组多了只列头尾和当前附近，手机上只列头、尾和当前
    let html = '';
    if (pages > 1) {
      const all = narrow.matches ? 4 : 7, near = narrow.matches ? [state.p] : [state.p - 1, state.p, state.p + 1];
      const ks = pages <= all ? Array.from({ length: pages }, (_, i) => i + 1)
        : [...new Set([1, ...near, pages].filter(k => k >= 1 && k <= pages))].sort((a, b) => a - b);
      const link = (k, label, cls, aria) => `<a class="${cls}" href="${url({ ...state, p: k }, '')}" data-p="${k}"${aria ? ` aria-label="${aria}"` : ''}${k === state.p && cls === 'k' ? ' aria-current="page"' : ''}>${label}</a>`;
      html += state.p > 1 ? link(state.p - 1, '←', 'step', '上一组') : '<span class="step" aria-hidden="true">←</span>';
      ks.forEach((k, i) => { if (i && k - ks[i - 1] > 1) html += '<span class="gap">…</span>'; html += link(k, range(list, k), 'k'); });
      html += state.p < pages ? link(state.p + 1, '→', 'step', '下一组') : '<span class="step" aria-hidden="true">→</span>';
    }
    pager.innerHTML = html;
    if (built) mark();
  };

  const go = k => {
    if (k < 1 || k > last.pages || k === state.p) return;
    state.p = k;
    history.pushState(null, '', url());
    render();
    const y = grid.getBoundingClientRect().top + scrollY - wrap.offsetHeight - 24;
    if (scrollY > y) scrollTo({ top: y, behavior: 'instant' });
  };
  const setQ = q => { state.q = q; state.p = 1; history.replaceState(null, '', url()); render(); };
  const setSort = s => {
    state.sort = s; state.p = 1;
    sortBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === s)));
    history.replaceState(null, '', url()); render();
  };

  // ---- 目次里的一千零一格：打开时才画；写了的格子能点，悬停看封面 ----
  let built = false;
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true;
  tip.innerHTML = '<img alt="" width="784" height="353"><p><b></b><span></span></p>';
  const mark = () => {
    const on = last.ts.length > 0, hit = new Set(last.list.map(r => r.w.no));
    cells.classList.toggle('filtering', on);
    for (const a of cells.querySelectorAll('a')) a.classList.toggle('hit', on && hit.has(+a.dataset.no));
  };
  const build = () => {
    if (built) return;
    built = true;
    let html = '';
    for (let v = 0; v < 11; v++) {
      html += `<div class="vol${v === 10 ? ' one' : ''}">`;
      for (let n = v * 100 + 1; n <= Math.min(v * 100 + 100, C.TOTAL); n++) {
        const w = byNo.get(n);
        html += w ? `<a href="${C.href(cfg, w)}" data-no="${n}" tabindex="-1"${n === cfg.count ? ' class="last"' : ''}></a>`
          : `<i${n === cfg.count + 1 ? ' class="next"' : ''}></i>`;
      }
      html += '</div>';
    }
    cells.innerHTML = html;
    cells.after(tip);
    mark();
    const show = a => {
      const w = byNo.get(+a.dataset.no), r = a.getBoundingClientRect(), box = cells.parentElement.getBoundingClientRect();
      tip.querySelector('img').src = `${cfg.works}${w.slug}/cover.webp`;
      tip.querySelector('b').textContent = C.pad(w.no);
      tip.querySelector('span').textContent = w.name;
      tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = Math.min(Math.max(r.left + r.width / 2 - box.left, half), box.width - half) + 'px';
      tip.style.top = (r.top - box.top) + 'px';
    };
    cells.addEventListener('pointerover', e => { const a = e.target.closest('a'); if (a && e.pointerType === 'mouse') show(a); else tip.hidden = true; });
    cells.addEventListener('pointerleave', () => { tip.hidden = true; });
  };
  index.addEventListener('toggle', () => {
    if (index.open) build();
    const h = index.open ? '#index' : '';
    if (location.hash !== h && (index.open || location.hash === '#index' || location.hash === '#toc')) history.replaceState(null, '', url(state, h));
  });
  if (location.hash === '#index' || location.hash === '#toc') index.open = true;

  // ---- 悬停换副封面：鼠标第一次移上来才去拿那张图，拿到了再淡入 ----
  const alt = li => {
    if (!li || li._alt) return;
    li._alt = true;
    const cv = li.querySelector('.cv'), img = new Image();
    img.className = 'b'; img.alt = ''; img.decoding = 'async';
    img.onload = () => img.classList.add('ok');
    img.src = cv.dataset.alt;
    cv.append(img);
  };
  grid.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') alt(e.target.closest('.w')); });
  grid.addEventListener('focusin', e => alt(e.target.closest('.w')));

  // ---- 交互 ----
  input.addEventListener('focus', more);
  input.addEventListener('input', () => setQ(input.value));
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (input.value) { input.value = ''; setQ(''); } else input.blur(); e.preventDefault(); }
    else if (e.key === 'Enter') { const a = $('.w h2 a', grid); if (a) location.href = a.href; }
    else if (e.key === 'ArrowDown') { const a = $('.w h2 a', grid); if (a) { e.preventDefault(); a.focus(); } }
  });
  sortBtns.forEach(b => b.addEventListener('click', () => setSort(b.dataset.sort)));
  none.querySelector('button').addEventListener('click', () => { input.value = ''; setQ(''); input.focus(); });
  prev.addEventListener('click', () => go(state.p - 1));
  next.addEventListener('click', () => go(state.p + 1));
  pager.addEventListener('click', e => {
    const a = e.target.closest('a[data-p]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); go(+a.dataset.p);
  });
  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = document.activeElement;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
    if (e.key === '/') { e.preventDefault(); input.focus(); input.select(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const k = state.p + (e.key === 'ArrowRight' ? 1 : -1);
      if (k >= 1 && k <= last.pages) { e.preventDefault(); go(k); }
    }
  });
  addEventListener('popstate', () => {
    read(); input.value = state.q;
    sortBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort)));
    render();
  });
  // 工具条贴到顶上时才露出下边线
  const sentinel = document.createElement('div');
  wrap.before(sentinel);
  new IntersectionObserver(([en]) => wrap.classList.toggle('stuck', !en.isIntersecting)).observe(sentinel);

  read();
  if (!state.q && input.value) { state.q = input.value; history.replaceState(null, '', url()); }   // 脚本到之前就打了字
  input.value = state.q;
  sortBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === state.sort)));
  render();
  if (state.q.trim()) more();
  root.classList.remove('pending');
})();
