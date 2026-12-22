// 提交前查一遍：仓库里的文本文件有没有本机路径、本地地址、密钥样的字符串，外链有没有超出白名单。
//   node tools/scan.mjs          查所有已跟踪和新加的文件（.gitignore 里的不查）
// 有问题就列出“文件:行 内容”并以 1 退出。个人信息（名字、邮箱、公司）这类没法写成通用规则，提交前还要自己再看一眼 diff。
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = [
  'tools/scan.mjs',          // 规则本身
  'tools/cdp.mjs',           // 浏览器驱动本来就连本机的调试端口
];
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(f => /\.(html|md|json|mjs|js|css|txt)$/.test(f) && !SKIP.includes(f) && !f.startsWith('sketchbook/lib/'))   // 速写本带的第三方库不查
  .filter(f => existsSync(join(root, f)));   // 已跟踪但工作区里删了或搬走了、还没暂存的，不查
const RULES = [
  // /home/visitor 是终端页演示用的
  ['本机路径', /\b[A-Za-z]:[\/](?:Users|Documents and Settings|Windows|Program Files)[\/]|\/(?:Users|home)\/(?!visitor\/)[a-z][\w.-]+\//],
  ['本地文件网址', /file:\/\/\//],
  ['本地地址', /\blocalhost\b|\b127\.0\.0\.1\b/],
  ['密钥', /\bsk-[A-Za-z0-9_-]{20,}|\bghp_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY/],
];
// 外链只许这几处：字体、本仓库、本站、SVG 命名空间，以及速写本里两格实时数据用的公开接口（天气、GitHub 状态）
const ALLOW = /^https?:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|github\.com\/yophon\/1001-pages|yophon\.github\.io\/1001-pages|www\.w3\.org\/|api\.open-meteo\.com\/|www\.githubstatus\.com\/)/;
const hits = [];
for (const f of files) {
  readFileSync(join(root, f), 'utf8').split('\n').forEach((l, i) => {
    for (const [what, re] of RULES) if (re.test(l)) hits.push(`${f}:${i + 1} ${what}  ${l.trim().slice(0, 100)}`);
    if (/(^|\/)[\w-]*licen[sc]e\.txt$/i.test(f)) return;   // 许可证原文里的网址是出处，不算外链；上面的敏感信息照查
    for (const u of l.match(/https?:\/\/[^\s"'`)<>\]]+/g) || []) if (!ALLOW.test(u)) hits.push(`${f}:${i + 1} 外链  ${u.slice(0, 100)}`);
  });
}
console.log(hits.length ? hits.join('\n') : `查了 ${files.length} 个文件，没发现问题`);
process.exit(hits.length ? 1 : 0);
