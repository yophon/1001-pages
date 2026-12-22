// 把各页主封面缩成一张大图 catalog/sheet.webp，给目录页的书口用：一次请求就能画出全部页面，清楚的封面随后再换上。
//   node tools/sheet.mjs
// 改过封面、加了页以后跑一次；忘了跑，build.mjs --check 会报出来。删页、调顺序不用重跑，格子按 slug 找。
// 同时写 catalog/sheet.json：每页在第几格、封面中间一条的平均色（大图还没到时先用它垫底）、封面文件的指纹（用来判断旧没旧）。
// 环境变量：PORT 调试端口，默认 9412
import { launch } from './cdp.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 196, H = 88, COLS = 10;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const slugs = JSON.parse(readFileSync(join(root, 'catalog', 'pages.json'), 'utf8')).map(p => p.slug);
const covers = slugs.map(s => readFileSync(join(root, 'pages', s, 'cover.webp')));

const b = await launch({ port: +(process.env.PORT || 9412) });
try {
  const p = await b.open('about:blank');
  await p.evaluate(`(() => {
    const c = document.createElement('canvas'); c.width = ${W * COLS}; c.height = ${H * Math.ceil(slugs.length / COLS)};
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    const o = document.createElement('canvas'); o.width = o.height = 1;
    const og = o.getContext('2d', { willReadFrequently: true }); og.imageSmoothingQuality = 'high';
    window.put = async (i, data) => {
      const img = new Image(); img.src = 'data:image/webp;base64,' + data; await img.decode();
      const x = i % ${COLS} * ${W}, y = Math.floor(i / ${COLS}) * ${H}, bmp = await createImageBitmap(img, { resizeWidth: ${W}, resizeHeight: ${H}, resizeQuality: 'high' });
      g.drawImage(bmp, x, y);
      const mid = g.getImageData(x + ${W / 2 - 4}, y, 8, ${H}).data, s = [0, 0, 0];
      for (let k = 0; k < mid.length; k += 4) for (let j = 0; j < 3; j++) s[j] += mid[k + j];
      return '#' + s.map(v => Math.round(v / (mid.length / 4)).toString(16).padStart(2, '0')).join('');
    };
    window.done = () => c.toDataURL('image/webp', .72).split(',')[1];
  })()`);
  const cells = {};
  for (let i = 0; i < slugs.length; i++) {
    const color = await p.evaluate(`put(${i}, '${covers[i].toString('base64')}')`);
    cells[slugs[i]] = [i, color, createHash('sha1').update(covers[i]).digest('hex').slice(0, 8)];
  }
  const out = Buffer.from(await p.evaluate('done()'), 'base64');
  writeFileSync(join(root, 'catalog', 'sheet.webp'), out);
  const rows = Object.entries(cells).map(([s, v]) => `    ${JSON.stringify(s)}: ${JSON.stringify(v)}`).join(',\n');
  writeFileSync(join(root, 'catalog', 'sheet.json'), `{\n  "w": ${W}, "h": ${H}, "cols": ${COLS},\n  "cells": {\n${rows}\n  }\n}\n`);
  console.log(`已存 catalog/sheet.webp（${slugs.length} 页，${Math.round(out.length / 1024)} KB）和 catalog/sheet.json`);
} finally { await b.close(); }
