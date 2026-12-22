// 一千零一页 · 目录脚本。
// 上半截是纯函数，只拼 HTML：tools/build.mjs 生成静态目录时也用它，所以静态的和脚本画的卡片是同一个样子。
// 下半截只在浏览器里跑：书口、搜索、排序、翻页、悬停副封面、网址状态和键盘。不开脚本时，最新一组卡片和目次照样能看、能点。
var Catalog = (() => {
  const PER = 24;          // 一组几页：1、2、3、4 列都排得满
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const pad = n => String(n).padStart(3, '0');
  // 界面上的字：cfg.t 是 strings.json 里这种语言的一份。英文分单复数的写成 [单数, 复数]
  const say = (cfg, k, n) => { const v = cfg.t[k]; return (Array.isArray(v) ? v[n === 1 ? 0 : 1] : v).replace('{n}', n); };
  const href = (cfg, w, id) => `${cfg.works}${w.slug}/index.html${id ? '#' + esc(id) : ''}`;

  // 一页的卡片，首页和旧页列表都用它（旧页的 w.no 是原来的页码，w.when 是换下的日期）。w 是 build.mjs 给的精简记录，cfg 里有 works（各页目录的前缀）、root（站点根的前缀）、count（写到第几页）
  const card = (w, cfg, eager = false) => {
    const url = href(cfg, w), dir = `${cfg.works}${w.slug}/`;
    const sk = w.sk ? `<a class="sk" href="${esc(cfg.root + w.sk[0])}">${esc(w.sk[1])}</a>` : '';
    const more = w.els.length
      ? `<details class="more"><summary>${say(cfg, 'elements', w.els.length)}</summary><ul class="els">${w.els.map(e => `<li><a href="${href(cfg, w, e[0])}">${esc(e[1])}</a></li>`).join('')}</ul>${sk}</details>`
      : w.acts.length
        ? `<details class="more"><summary>${say(cfg, 'acts')}</summary><ul class="els acts">${w.acts.map(a => `<li>${esc(a)}</li>`).join('')}</ul>${sk}</details>`
        : '';
    return `<li class="w${w.no === cfg.count ? ' is-new' : ''}" data-no="${w.no}">`
      + `<a class="cv" href="${url}" tabindex="-1" aria-hidden="true" data-alt="${dir}cover-alt.webp">`
      + `<img src="${dir}cover.webp" alt="${esc(w.alt)}" width="784" height="353" decoding="async"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}></a>`
      + `<div class="cap"><h2><a href="${url}"><span class="no">${pad(w.no)}</span><span class="nm">${esc(w.name)}</span></a></h2>${w.when ? `<time class="when" datetime="${w.when}">${w.when}</time>` : ''}`
      + `<p class="sum">${esc(w.sum)}</p>${more}</div></li>`;
  };

  // 目次：按一百页一卷分组，从 001 往后排。不开脚本时这里是浏览全部页面的入口
  const toc = (list, cfg) => {
    const vols = [];
    for (const w of list) (vols[Math.ceil(w.no / 100) - 1] ||= []).push(w);
    return vols.map((ws, v) => ws && `<section class="vol"><h3>${pad(v * 100 + 1)}${v < 10 ? '–' + pad(v * 100 + 100) : ''}</h3><ol>${ws.map(w =>
      `<li><a href="${href(cfg, w)}" data-no="${w.no}"><span class="no">${pad(w.no)}</span>${esc(w.name)}</a></li>`).join(' ')}</ol></section>`).filter(Boolean).join('');
  };

  return { PER, esc, pad, say, href, card, toc };
})();

if (typeof document !== 'undefined') (() => {
  const C = Catalog, $ = (s, r = document) => r.querySelector(s), root = document.documentElement;
  const dataEl = $('#catalog-data');
  if (!dataEl) return;
  const cfg = JSON.parse(dataEl.textContent);
  const asc = cfg.list, byNo = new Map(asc.map(w => [w.no, w]));
  const norm = s => String(s).normalize('NFKC').toLowerCase();
  for (const w of asc) {
    w.hay = norm([w.name, w.aka, w.slug, w.sum, w.alt, ...w.acts, ...w.els.flatMap(e => [e[1], e[2]])].join(' '));
    w.elHay = w.els.map(e => [norm(e[1]), norm(e[2])]);
    w.nameHay = norm(w.name + ' ' + w.aka);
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
  const index = $('#index'), toc = $('#toc');
  const tpl = document.createElement('template');
  const nodes = new Map();   // 页码 → 卡片；翻回来、改搜索词都用同一个节点，封面不重载
  for (const li of grid.children) nodes.set(+li.dataset.no, li);
  const nodeOf = w => {
    let li = nodes.get(w.no);
    if (!li) { tpl.innerHTML = C.card(w, cfg); li = tpl.content.firstElementChild; nodes.set(w.no, li); }
    return li;
  };

  // ---- 书口：每页封面竖着露一条，翻开的那页整张摊平 ----
  // 指到哪一条就翻开哪一页；指针落在翻开的那页上时不动，好看清、好点进去。手指横着拖，一页一页往前后翻。
  // f 是翻到的位置（带小数），一直追着 to（该翻开第几页）走，所以隔得远时会把中间的页一张张翻过去。
  const edge = (() => {
    const box = $('.edge'), cv = $('canvas', box), link = $('.open', box), label = $('.label'), g = cv.getContext('2d');
    const [no, nm, sum] = ['.no', '.nm', '.sum'].map(s => $(s, label));
    const list = asc.slice(-200), N = list.length;   // 再多一条就不到一像素了，只摆最近两百页
    const CW = 784, CH = 353, SP = 64;               // 封面的尺寸；窄条从封面正中取这么宽，先攒到一张画布上，不用每帧去动大图
    const spine = document.createElement('canvas');
    spine.width = SP * N; spine.height = CH;
    const sg = spine.getContext('2d');
    const full = [], X = new Float64Array(N + 1), K = new Float64Array(N), show = new Float32Array(N).fill(1);
    let W = 0, H = 0, D = 1, openW = 0, base = 0, narrowBand = false;
    let f = 0, to = N - 1, spread = 1, raf = 0, before = 0, intro = -1, hold = false, only = null, shown = -1, small = null, running = 0;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');

    // 各页左边缘的位置。wide 是同时张开几页：停住时只开一页，翻得快时前后几页一起半开
    const place = wide => {
      let all = 0, x = 0;
      for (let i = 0; i < N; i++) { const t = Math.max(0, 1 - Math.abs(i - f) / wide); all += K[i] = t * t * (3 - 2 * t); }
      for (let i = 0; i < N; i++) { X[i] = x; x += base + (openW - base) * K[i] / all; }
      X[N] = x;
    };
    const draw = () => {
      place(spread);
      g.clearRect(0, 0, cv.width, cv.height);
      const gap = base >= 3 ? Math.round(D) : base >= 2 ? 1 : 0, least = base < 2 ? .16 : 0, fw = H * CW / CH * D;
      for (let i = 0; i < N; i++) {
        const a = Math.round(X[i] * D), w = Math.round(X[i + 1] * D) - a - (i < N - 1 ? gap : 0);
        if (w <= 0) continue;
        const part = Math.min(1, Math.max(least, w / fw)), th = list[i].th;   // 露出封面正中多宽的一段；一条不到两像素时多取些压进去，免得黑白相间扎眼
        g.globalAlpha = show[i];
        if (full[i] && part * CW <= SP) g.drawImage(spine, (i + .5) * SP - part * CW / 2, 0, part * CW, CH, a, 0, w, cv.height);
        else if (full[i]) g.drawImage(full[i], (1 - part) / 2 * CW, 0, part * CW, CH, a, 0, w, cv.height);
        else if (small && th) {
          const [, sw, sh, cols] = cfg.sheet;
          g.drawImage(small, th[0] % cols * sw + (1 - part) / 2 * sw, Math.floor(th[0] / cols) * sh, part * sw, sh, a, 0, w, cv.height);
        } else { g.fillStyle = th ? th[1] : '#888'; g.fillRect(a, 0, w, cv.height); }
      }
      g.globalAlpha = 1;
    };

    // 书名：两个“一”一长一短，跟着翻到的位置此消彼长，“千零”正好走在翻开的那页上头。全长 T，拉长的部分一共 E
    const [y1, qian, y2] = ['.mark .y1', '.mark .qian', '.mark .y2'].map(s => $(s)), mark = $('.mark'), tally = $('.tally');
    const yi = e => `M${787 + e} 330q0 0 17 15q17 15 43 38q25 23 54 49q28 25 50 46q-2 8 -10 12q-9 4 -22 4h${-910 - e}l-9 -32h${694 + e}z`;
    const title = () => {
      // 窄屏上英文那行小字比中文长，两个“一”各留出一截，免得字压到旁边的笔画上
      const wide = narrowBand && cfg.lang === 'en', lead = !wide ? 0 : W < 350 ? 950 : 600, tail = wide ? 150 : 0;
      const T = !narrowBand ? 6500 : wide ? 5600 + lead : 5500, E = T - 5110, e = Math.round(lead + (E - lead - tail) * (N > 1 ? f / (N - 1) : 1));
      mark.setAttribute('viewBox', `0 0 ${T} 980`);
      y1.setAttribute('d', yi(e)); y2.setAttribute('d', yi(E - e));
      qian.setAttribute('transform', `translate(${1041 + e})`);
      y2.setAttribute('transform', `translate(${3126 + e})`);
      mark.lastElementChild.setAttribute('transform', `translate(${T - 943})`);
      tally.style.left = (3126 + e) / T * 100 + '%';
    };
    const name = () => {
      const i = Math.round(f), w = list[i];
      if (i !== shown) { shown = i; no.textContent = C.pad(w.no); nm.textContent = w.name; }
      const still = i === to && Math.abs(f - to) < .02;
      if (still) sum.textContent = w.sum;
      label.classList.toggle('still', still);
      label.style.transform = narrowBand ? '' : `translateX(${N > 1 ? f / (N - 1) * (W - openW) : 0}px)`;
    };

    const frame = t => {
      const dt = Math.min(50, t - before || 16), was = f;
      before = t;
      if (intro >= 0) {   // 开场翻一遍：按帧累计时间，哪一帧卡了也不会跳过一段
        intro += Math.min(dt, 25);
        const p = Math.min(1, intro / 1700), q = p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2;
        f = to * q;
        if (p === 1) { intro = -1; pump(); }
      } else if (!hold) f += (to - f) * (1 - Math.exp(-dt / 75));
      if (Math.abs(to - f) < .003) f = to;
      const want = 1 + Math.min(3, Math.abs(f - was) / dt * 1000 / 32);
      spread += (want - spread) * (1 - Math.exp(-dt / 60));
      if (spread < 1.004) spread = 1;
      let fading = false;
      for (let i = 0; i < N; i++) {
        const s = !only || only.has(list[i].no) ? 1 : .1;
        if (Math.abs(s - show[i]) > .01) { show[i] += (s - show[i]) * (1 - Math.exp(-dt / 80)); fading = true; } else show[i] = s;
      }
      draw(); title(); name();
      raf = (f !== to && !hold) || spread !== 1 || intro >= 0 || fading ? requestAnimationFrame(frame) : 0;
    };
    const wake = () => { if (!raf && W) { before = 0; raf = requestAnimationFrame(frame); } };

    // 清楚的封面：先拿翻开的这页和左右两页，再由近到远拿其余的；开场翻动时只拿头几张，免得抢显卡。窄屏上一条只有一两像素，看不出差别，只拿附近的
    const pump = () => {
      const reach = hold || intro >= 0 ? 1 : narrowBand || navigator.connection?.saveData ? 2 : N;
      while (running < 6) {
        let best = -1;
        for (let i = 0; i < N; i++) if (full[i] === undefined && Math.abs(i - to) <= reach && (best < 0 || Math.abs(i - to) < Math.abs(best - to))) best = i;
        if (best < 0) return;
        const i = best, img = new Image();
        full[i] = null; running++;
        img.fetchPriority = Math.abs(i - to) < 2 ? 'high' : 'low';
        img.src = `${cfg.works}${list[i].slug}/cover.webp`;
        img.decode().then(() => { sg.drawImage(img, (CW - SP) / 2, 0, SP, CH, i * SP, 0, SP, CH); full[i] = img; wake(); }, () => {}).finally(() => { running--; pump(); });
      }
    };

    const aim = k => {
      k = Math.max(0, Math.min(N - 1, k));
      if (k !== to) { intro = -1; hold = false; }
      if (k !== to) { to = k; if (calm.matches) f = to; pump(); }
      const w = list[to];
      link.href = C.href(cfg, w);
      link.setAttribute('aria-label', `${C.pad(w.no)} ${w.name}`);
      link.style.left = to * base + 'px'; link.style.width = openW + 'px';
      wake();
    };
    // 指针在哪一页上，按翻定以后的位置算，不按动画走到一半的位置算，免得页在指针底下连着翻
    const at = x => {
      const l = to * base;
      return x < l ? Math.floor(x / base) : x > l + openW ? to + 1 + Math.floor((x - l - openW) / base) : to;
    };
    const size = () => {
      const r = box.getBoundingClientRect();
      W = r.width; H = r.height; D = Math.min(3, devicePixelRatio || 1);
      narrowBand = W < 640;
      openW = N > 1 ? Math.min(H * CW / CH, W * (narrowBand ? .68 : .6)) : Math.min(H * CW / CH, W);
      base = N > 1 ? (W - openW) / (N - 1) : 0;
      cv.width = Math.round(W * D); cv.height = Math.round(H * D);
      label.style.width = narrowBand ? '' : openW + 'px';
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      link.style.left = to * base + 'px'; link.style.width = openW + 'px';
      draw(); title(); name(); wake();
    };

    let drag = null, dragged = false;
    box.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { const k = at(e.clientX - box.getBoundingClientRect().left); if (k !== to) aim(k); return; }
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 6) dragged = true;
      if (dragged) aim(Math.round(drag.k + dx / 5));
    });
    box.addEventListener('pointerdown', e => { dragged = false; if (e.pointerType !== 'mouse') { drag = { x: e.clientX, k: to }; box.setPointerCapture(e.pointerId); } });
    for (const n of ['pointerup', 'pointercancel']) box.addEventListener(n, () => { drag = null; });
    box.addEventListener('click', e => {
      if (dragged) { e.preventDefault(); return; }
      const x = e.clientX - box.getBoundingClientRect().left;
      if (e.detail && at(x) !== to) { e.preventDefault(); aim(at(x)); }
      else if (e.target !== link) location.href = link.href;   // 手指按下时事件归了外框，点在翻开的那页上也要能进去
    });
    link.addEventListener('keydown', e => {
      const k = { ArrowLeft: to - 1, ArrowRight: to + 1, Home: 0, End: N - 1 }[e.key];
      if (k !== undefined) { e.preventDefault(); aim(k); }
    });

    // 从作品页回来，停在刚才那页；头一回来或者刷新，从第一页翻起，随手停在近三十页里的一页，避开最新六页：它们就在下面列表的头两排
    const KEY = '1001-pages:open';
    let back = -1;
    try { if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') back = list.findIndex(w => w.slug === sessionStorage.getItem(KEY)); } catch {}
    addEventListener('pagehide', () => { try { sessionStorage.setItem(KEY, list[to].slug); } catch {} });
    const lo = Math.max(0, N - 32), hi = Math.max(lo, N - 7);
    to = back >= 0 ? back : lo + Math.floor(Math.random() * (hi - lo + 1));
    hold = !(back >= 0 || calm.matches || location.hash || location.search);
    if (!hold) f = to;
    aim(to);
    new ResizeObserver(size).observe(box);
    const start = () => { if (hold) { hold = false; intro = 0; } wake(); pump(); };
    if (cfg.sheet) {
      const img = new Image();
      img.src = cfg.sheet[0];
      img.decode().then(() => { small = img; }, () => {}).finally(start);
    } else start();
    // 搜索时只亮着对上的页；翻开的这页没对上，就翻到第一个结果去
    return { only: (s, no) => {
      only = s;
      const k = s && !s.has(list[to].no) ? list.findIndex(w => w.no === no) : -1;
      if (k >= 0) aim(k); else wake();
    } };
  })();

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
        const [id, own, other] = w.els[i], ownHit = ts.some(t => w.elHay[i][0].includes(t));
        return `<a href="${C.href(cfg, w, id)}">${marked(own, re)}${!ownHit && other ? ` <span class="en">${marked(other, re)}</span>` : ''}</a>`;
      }).join('') + (r.hits.length > shown.length ? `<span class="etc">${C.say(cfg, 'etc', r.hits.length)}</span>` : '');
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
      ? (pages > 1 ? `${range(list, state.p)} · ` : '') + C.say(cfg, 'total', asc.length)
      : list.length ? C.say(cfg, 'pages', list.length) + (els ? ` · ${C.say(cfg, 'elements', els)}` : '') : '';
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
      html += state.p > 1 ? link(state.p - 1, '←', 'step', C.say(cfg, 'prev')) : '<span class="step" aria-hidden="true">←</span>';
      ks.forEach((k, i) => { if (i && k - ks[i - 1] > 1) html += '<span class="gap">…</span>'; html += link(k, range(list, k), 'k'); });
      html += state.p < pages ? link(state.p + 1, '→', 'step', C.say(cfg, 'next')) : '<span class="step" aria-hidden="true">→</span>';
    }
    pager.innerHTML = html;
    grid.classList.toggle('searching', ts.length > 0);
    const hit = ts.length ? new Set(list.map(r => r.w.no)) : null;   // 搜索时书口和目次里没对上的页退下去
    toc.classList.toggle('filtering', !!hit);
    for (const a of toc.querySelectorAll('a')) a.classList.toggle('hit', !!hit && hit.has(+a.dataset.no));
    edge.only(hit, list[0]?.w.no);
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

  // ---- 目次：鼠标停在页名上，旁边浮出封面 ----
  const tip = document.createElement('img');
  tip.className = 'tip'; tip.alt = ''; tip.width = 784; tip.height = 353; tip.hidden = true;
  index.append(tip);
  toc.addEventListener('pointerover', e => {
    const a = e.target.closest('a');
    if (!a || e.pointerType !== 'mouse') { tip.hidden = true; return; }
    const r = a.getBoundingClientRect(), box = index.getBoundingClientRect();
    tip.src = `${cfg.works}${byNo.get(+a.dataset.no).slug}/cover.webp`;
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight, up = r.top - h - 10 > wrap.offsetHeight;
    tip.style.left = Math.min(Math.max(r.left - box.left, 0), box.width - w) + 'px';
    tip.style.top = (up ? r.top - h - 10 : r.bottom + 10) - box.top + 'px';
  });
  toc.addEventListener('pointerleave', () => { tip.hidden = true; });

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
  // 切换语言：记住选的，搜索、排序、第几组一起带过去
  for (const a of document.querySelectorAll('.lang')) a.addEventListener('click', () => {
    try { localStorage.setItem('1001-pages:lang', a.hreflang === 'en' ? 'en' : 'zh'); } catch {}
    a.href = a.getAttribute('href').split(/[?#]/)[0] + location.search;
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
