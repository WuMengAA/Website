// 星集控站点 · 视觉基线检查（2026-11-28）
// 用途：发布链美学验收 —— 每次发布后对生产关键页截图，与上次基线逐像素对比，漂移可见。
// 用法：
//   node visual-check.mjs --target=https://www.245959623.xyz --mode=baseline   # 存基线
//   node visual-check.mjs --target=https://www.245959623.xyz --mode=check      # 对比基线
// 依赖：playwright-core（系统 Edge）+ pngjs + pixelmatch
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright-core';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ENV_FILE = 'D:\\Stelarith\\Stelarith-website\\stelarith\\.env';
const ROOT = 'D:\\Stelarith\\_visual';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...rest] = a.replace(/^--/, '').split('=');
    return [k, rest.join('=') || true];
  })
);
const target = String(args.target || 'https://www.245959623.xyz').replace(/\/$/, '');
const mode = args.mode === 'baseline' ? 'baseline' : 'check';

// 页面清单：key / 路径 / 允许差异比例（动态内容页放宽）
const PAGES = [
  { key: 'home', url: '/', maxDiff: 0.015 },
  { key: 'announcements', url: '/announcements', maxDiff: 0.02 },
  { key: 'admin-login', url: '/admin/login', maxDiff: 0.015 },
  { key: 'admin-home', url: '/admin', maxDiff: 0.03, auth: true },
  { key: 'admin-announcements', url: '/admin/announcements', maxDiff: 0.03, auth: true },
  { key: 'admin-users', url: '/admin/users', maxDiff: 0.03, auth: true },
  { key: 'admin-security', url: '/admin/security', maxDiff: 0.10, auth: true },
  { key: 'admin-backup', url: '/admin/backup', maxDiff: 0.03, auth: true },
  { key: 'admin-media', url: '/admin/media', maxDiff: 0.08, auth: true },
  { key: 'admin-activities', url: '/admin/activities', maxDiff: 0.12, auth: true, fullPage: false },
];

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const baseDir = path.join(ROOT, 'baseline');
const runDir = mode === 'check' ? path.join(ROOT, 'runs', stamp) : baseDir;
fs.mkdirSync(baseDir, { recursive: true });
fs.mkdirSync(runDir, { recursive: true });

function readEnv(key) {
  if (process.env[key]) return process.env[key];
  const line = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).find((l) => l.startsWith(key + '='));
  if (!line) throw new Error(`env 缺 ${key}`);
  return line.slice(key.length + 1).trim().replace(/^"|"$/g, '');
}

function pixelDiff(aPath, bPath, diffPath) {
  const a = PNG.sync.read(fs.readFileSync(aPath));
  const b = PNG.sync.read(fs.readFileSync(bPath));
  if (a.width !== b.width || a.height !== b.height) {
    const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height);
    const out = new PNG({ width: w, height: h });
    pixelmatch(a.data, b.data, out.data, w, h, { threshold: 0.1 });
    fs.writeFileSync(diffPath, PNG.sync.write(out));
    return { ratio: 1, note: `尺寸变化 ${a.width}x${a.height} → ${b.width}x${b.height}` };
  }
  const out = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, out.data, a.width, a.height, { threshold: 0.1 });
  fs.writeFileSync(diffPath, PNG.sync.write(out));
  return { ratio: n / (a.width * a.height), note: `${n} px` };
}

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--disable-gpu'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  await ctx.addInitScript(() => {
    const s = document.createElement('style');
    s.textContent = '*{animation:none!important;transition:none!important;caret-color:transparent!important}';
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s));
  });
  const page = await ctx.newPage();

  const pw = readEnv('ADMIN_PASSWORD');
  const results = [];
  const capture = async (p) => {
    const file = path.join(runDir, p.key + '.png');
    const pg = await ctx.newPage();
    await pg.goto(target + p.url, { waitUntil: 'load', timeout: 30000 }).catch(() => {});
    await pg.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(400);
    // 登录后页面被弹回登录页 → 记失败
    const bounced = p.auth && pg.url().includes('/admin/login');
    await pg.screenshot({ path: file, timeout: 30000, animations: 'disabled' });
    await pg.close();
    const size = fs.statSync(file).size;
    const row = { key: p.key, url: p.url, file, status: bounced ? 'BOUNCED' : 'CAPTURED', size, diff: null };
    if (mode === 'check') {
      const bPath = path.join(baseDir, p.key + '.png');
      if (!fs.existsSync(bPath)) row.status = 'NO-BASELINE';
      else {
        const d = pixelDiff(bPath, file, path.join(runDir, p.key + '.diff.png'));
        row.diff = d;
        row.status = d.ratio > p.maxDiff ? 'DRIFT' : 'OK';
      }
    }
    results.push(row);
    console.log(`[${row.status}] ${p.key} ${row.diff ? (row.diff.ratio * 100).toFixed(2) + '% ' + row.diff.note : row.size + 'B'}`);
    return row;
  };

  // ① 公开页先截（登录后再访问 /admin/login 会被 302 到 /admin，截不到登录页本体）
  for (const p of PAGES.filter((x) => !x.auth)) await capture(p);

  // ② 登录一次，后续带 cookie
  await page.goto(target + '/admin/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.fill('input[name="username"]', 'admin');
  await page.fill('input[name="password"]', pw);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForTimeout(800);
  if (page.url().includes('/admin/login')) {
    console.error('LOGIN FAILED, url=' + page.url());
    await browser.close();
    process.exit(2);
  }
  console.log('login ok ->', page.url());

  // ③ 后台页
  for (const p of PAGES.filter((x) => x.auth)) {
    const row = await capture(p);
    if (row.status === 'BOUNCED') { console.error('登录态失效，中止'); break; }
  }

  const md = [
    `# 视觉基线报告 · ${mode} · ${stamp}`,
    '',
    `目标：${target}`,
    '',
    '| 页面 | 状态 | 差异 | 阈值 |',
    '|---|---|---|---|',
    ...results.map((r) => {
      const p = PAGES.find((x) => x.key === r.key);
      const d = r.diff ? (r.diff.ratio * 100).toFixed(2) + '%' + (r.diff.note ? '（' + r.diff.note + '）' : '') : r.size + 'B';
      return `| ${r.key} | ${r.status} | ${d} | ${(p.maxDiff * 100).toFixed(1)}% |`;
    }),
  ].join('\n');
  fs.writeFileSync(path.join(runDir, 'report.md'), md);
  console.log('report: ' + path.join(runDir, 'report.md'));

  await browser.close();
  const bad = results.filter((r) => ['DRIFT', 'BOUNCED', 'NO-BASELINE'].includes(r.status));
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(3); });




