// 提交前一条命令查完：依次跑 build.mjs --check、verify.mjs、scan.mjs，各自的输出照原样打出来，最后汇总。
//   node tools/check.mjs              全部
//   node tools/check.mjs lake rain    verify 只报和这几页有关的问题（另外两个照常查全站）
// 任何一个没过就以 1 退出。个人信息还要自己看一眼 diff，见 scan.mjs 的说明。
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const slugs = process.argv.slice(2);
const steps = [
  ['目录和页码', 'build.mjs', ['--check']],
  ['结构和站内链接', 'verify.mjs', slugs],
  ['敏感信息和外链', 'scan.mjs', []],
];
const results = [];
for (const [what, file, args] of steps) {
  console.log(`\n== ${what}：node tools/${file}${args.length ? ' ' + args.join(' ') : ''}`);
  const r = spawnSync(process.execPath, [join(here, file), ...args], { stdio: 'inherit' });
  results.push([what, file, r.status === 0, r.error ? r.error.message : r.status]);
}
console.log('\n== 汇总');
for (const [what, file, ok, code] of results) console.log(`${ok ? '过' : '没过'}  ${what}（${file}${ok ? '' : `，退出码 ${code}`}）`);
process.exit(results.every(r => r[2]) ? 0 : 1);
