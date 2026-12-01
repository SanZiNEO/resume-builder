#!/usr/bin/env node
/**
 * 样式手册生成器（纯 Node ESM）：把 styles/ 里所有风格套打包成可交付的成品。
 *
 *   node scripts/style-book.mjs                     # 全流程：画廊 + 手册 + PDF + 打包
 *   node scripts/style-book.mjs --no-pdf            # 只出 HTML（快）
 *   node scripts/style-book.mjs --no-zip            # 出目录不压缩
 *   node scripts/style-book.mjs --out output/xx
 *   node scripts/style-book.mjs --gallery-screenshot docs/style-book-preview.png
 *
 * 产物（默认 output/styles-book-{YYYYMMDD-HHMMSS}/）：
 *   00-README.md                包内说明 + 风格清单表
 *   gallery.html                横向对比画廊（2 列卡片，浏览器直接看）
 *   specimen.html               A4 手册源文件（1 页封面 + 每套 1 页）
 *   style-book.pdf              手册成品，A4 竖版
 *   简历样式手册-{N}套-{M}页.pdf  同上，文件名自带套数与页数
 *   suites/01-ed-editorial.pdf  单套拆页 PDF，方便单独发给别人
 *   css/…                       全部样式文件副本，包是自包含的
 *   suites.yaml                 风格登记表副本
 *   manifest.json               机器可读清单（含每套文件列表）
 *   INDEX.md                    样式库索引副本
 *
 * 数据源是 styles/suites.yaml，新增风格只要在样式目录放好文件、在登记表加一条。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.dirname(HERE);
const STYLES = path.join(BASE, 'styles');
const OUT = path.join(BASE, 'output');
const PREVIEW = path.join(BASE, 'preview');

const CATS = ['theme', 'section', 'item', 'block', 'field'];
const BASE_CATS = ['content-area', 'zone', 'section', 'item', 'block', 'field', 'layout'];

// ──────────────────────────────────────────────────────────────
// CLI
// ──────────────────────────────────────────────────────────────
const HELP = `样式手册生成器（纯 Node，无 Python 依赖）

用法：
  node scripts/style-book.mjs [选项]

选项：
  --out <dir>                    输出目录（默认 output/styles-book-{时间戳}）
  --no-pdf                       跳过 PDF 导出
  --no-split                     跳过单套拆页 PDF
  --no-zip                       不压缩成 zip
  --no-index                     不更新 styles/INDEX.md 与 styles/manifest.json
  --gallery-screenshot <png>     只生成 README 用精选首屏截图（1440×900 @2x）
  --screenshot-width <px>        截图宽度（默认 1440）
  --screenshot-height <px>       截图高度（默认 900）
  --chrome <path>                指定 Chrome / Edge 可执行文件
  -h, --help                     显示本帮助

环境变量：
  PUPPETEER_EXECUTABLE_PATH      浏览器路径（优先于自动探测）

示例：
  node scripts/style-book.mjs --no-pdf --no-zip
  node scripts/style-book.mjs --out output/style-book-test --no-zip
  node scripts/style-book.mjs --gallery-screenshot docs/style-book-preview.png
`;

function parseArgs(argv) {
  const opts = {
    out: null,
    pdf: true,
    split: true,
    zip: true,
    index: true,
    screenshot: null,
    width: 1440,
    height: 900,
    chrome: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const need = (name) => {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${name} 缺少参数值`);
      }
      i += 1;
      return value;
    };
    switch (arg) {
      case '--out': opts.out = need(arg); break;
      case '--no-pdf': opts.pdf = false; break;
      case '--no-split': opts.split = false; break;
      case '--no-zip': opts.zip = false; break;
      case '--no-index': opts.index = false; break;
      case '--gallery-screenshot': opts.screenshot = need(arg); break;
      case '--screenshot-width': opts.width = Number(need(arg)); break;
      case '--screenshot-height': opts.height = Number(need(arg)); break;
      case '--chrome': opts.chrome = need(arg); break;
      case '-h':
      case '--help': opts.help = true; break;
      default:
        throw new Error(`未知参数：${arg}`);
    }
  }
  if (!Number.isFinite(opts.width) || opts.width < 800) throw new Error('截图宽度不得小于 800');
  if (!Number.isFinite(opts.height) || opts.height < 600) throw new Error('截图高度不得小于 600');
  return opts;
}

// ──────────────────────────────────────────────────────────────
// 数据
// ──────────────────────────────────────────────────────────────
async function loadYaml() {
  const mod = await import('yaml');
  return mod.default ?? mod;
}

async function loadSuites() {
  const YAML = await loadYaml();
  const text = fs.readFileSync(path.join(STYLES, 'suites.yaml'), 'utf8');
  const data = YAML.parse(text) ?? {};
  const suites = [];
  for (const group of data.groups ?? []) {
    const gname = group.name ?? '';
    for (const suite of group.suites ?? []) {
      suites.push({ ...suite, group: gname });
    }
  }
  return suites;
}

function read(file) {
  return fs.readFileSync(file, 'utf8').trim();
}

function cssFilesIn(category) {
  const dir = path.join(STYLES, category);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.css'))
    .sort((a, b) => a.localeCompare(b));
}

function collectCss(prefix) {
  const chunks = [];
  for (const cat of CATS) {
    const dir = path.join(STYLES, cat);
    if (!fs.existsSync(dir)) continue;
    const names = fs.readdirSync(dir)
      .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.css'))
      .sort((a, b) => a.localeCompare(b));
    for (const name of names) chunks.push(read(path.join(dir, name)));
    const single = path.join(dir, `${prefix}.css`);
    if (fs.existsSync(single)) chunks.push(read(single));
  }
  return chunks.join('\n\n');
}

function baseCss() {
  const chunks = [];
  for (const cat of BASE_CATS) {
    const file = path.join(STYLES, cat, 'default.css');
    if (fs.existsSync(file)) chunks.push(read(file));
  }
  return chunks.join('\n');
}

function suiteFiles(prefix) {
  const out = [];
  for (const cat of CATS) {
    const dir = path.join(STYLES, cat);
    if (!fs.existsSync(dir)) continue;
    const names = fs.readdirSync(dir)
      .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.css'))
      .sort((a, b) => a.localeCompare(b));
    for (const name of names) out.push(`${cat}/${name}`);
    if (fs.existsSync(path.join(dir, `${prefix}.css`))) out.push(`${cat}/${prefix}.css`);
  }
  return out;
}

function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function stamp(date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

function humanTime(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

// ──────────────────────────────────────────────────────────────
// 示范内容（虚构，仅用于排版对比）
// ──────────────────────────────────────────────────────────────
const DEMO_MAIN = {
  title: '校园二手书流转小程序',
  meta: '2025.03 – 2025.09',
  sub: '产品负责人 · 3 人团队',
  tags: ['微信小程序', '产品设计', '冷启动'],
  bullets: [
    '访谈 6 个院系 32 位同学、回收 214 份问卷，发现「教材只用一学期」才是二手书流转的真实阻力',
    '把发布流程从 7 步压到 3 步，扫码识别 ISBN 自动填充书名与原价，首月成交 1,180 单',
  ],
  metric: '<strong>1,180</strong> 首月成交 · <strong>46%</strong> 次月留存 · <strong>3 步</strong> 发布路径 · <strong>214</strong> 份有效问卷',
  grid: [
    '需求验证：访谈 + 问卷交叉',
    '流程重做：7 步压到 3 步',
    '冷启动：先做 3 个院系',
    '数据看板：成交 / 留存 / 转手率',
  ],
  quote: '「书不用卖，让它自己找到下一届。」',
  flat: {
    title: '内容增长实验',
    meta: '2025.10 – 2025.12',
    sub: '独立完成',
    tags: ['内容运营', '数据分析'],
    bullets: [
      '拆解 320 条同类笔记，定位到「封面 + 前 3 秒」是完播率的两处断点',
      '改版 12 条后平均完播率从 21% 提到 39%，单条最高 8.6 万播放',
    ],
  },
  rule: {
    title: '电商平台 · 运营实习生',
    meta: '2025.07 – 2025.09',
    sub: '活动运营',
    tags: ['活动配置', 'SQL'],
    bullets: [
      '负责 3 个品类的日常活动配置，累计上线 27 场，平均转化率提升 12%',
      '用 SQL 重建活动效果看板，把一次复盘从 2 天压缩到 2 小时',
    ],
  },
  skill: '用户访谈 · 问卷设计 · 竞品分析 · 内容策略 · 活动策划 · SQL · Python · Figma',
  skillSub: '英语 CET-6 · 普通话二级甲等',
  skillTags: ['可实习 4 天 / 周', '2026 届'],
};

function tagHtml(prefix, text) {
  return `<span class="tag ${prefix}-tag">${text}</span>`;
}

function demoBody(prefix, compact = false) {
  const cls = (kind) => `${prefix}-${kind}`;
  const d = DEMO_MAIN;
  const tags = d.tags.map((t) => tagHtml(prefix, t)).join('');
  const bullets = d.bullets.map((b) => `<li>${b}</li>`).join('');

  const card = `
      <div class="entry ${cls('card')}">
        <div class="block ${cls('block')}">
          <div class="entry-header">
            <span class="entry-title ${cls('title')}">${d.title}</span>
            <span class="entry-meta ${cls('meta')}">${d.meta}</span>
          </div>
          <div class="entry-sub ${cls('sub')}">${d.sub}${tags}</div>
          <div class="entry-body ${cls('body')} dot-list"><ul>${bullets}</ul></div>
        </div>`;

  if (compact) return `${card}\n      </div>`;

  const grid = d.grid.map((g) => `<li>${g}</li>`).join('');
  return `${card}
        <div class="block ${cls('block')} ${cls('metric')}">
          <div class="entry-body ${cls('body')}"><ul><li>${d.metric}</li></ul></div>
        </div>
        <div class="block ${cls('block')} ${cls('grid')}">
          <div class="entry-body ${cls('body')}"><ul>${grid}</ul></div>
        </div>
        <div class="block ${cls('block')} ${cls('quote')}">
          <div class="entry-body ${cls('body')}"><p class="block-text">${d.quote}</p></div>
        </div>
      </div>`;
}

function entryBlock(prefix, variant) {
  const cls = (kind) => `${prefix}-${kind}`;
  const d = DEMO_MAIN[variant];
  const tags = d.tags.map((t) => tagHtml(prefix, t)).join('');
  const bullets = d.bullets.map((b) => `<li>${b}</li>`).join('');
  return `
        <div class="entry ${cls(`card-${variant}`)}">
          <div class="entry-header">
            <span class="entry-title ${cls('title')}">${d.title}</span>
            <span class="entry-meta ${cls('meta')}">${d.meta}</span>
          </div>
          <div class="entry-sub ${cls('sub')}">${d.sub}${tags}</div>
          <div class="entry-body ${cls('body')} dot-list"><ul>${bullets}</ul></div>
        </div>`;
}

// ──────────────────────────────────────────────────────────────
// HTML：画廊
// ──────────────────────────────────────────────────────────────
const GALLERY_SHELL_CSS = `
* { box-sizing: border-box; }
body { margin: 0; padding: 34px 20px 70px; background: #e7e7e7;
  font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111; }
.g-head { max-width: 940px; margin: 0 auto 10px; }
.g-head h1 { font-size: 22px; margin: 0 0 8px; letter-spacing: -0.01em; }
.g-head p { margin: 0; font-size: 12.5px; line-height: 1.8; color: #555; }
.g-nav { max-width: 940px; margin: 18px auto 0; font-size: 11.5px; line-height: 2; color: #666; }
.g-nav a { color: #444; text-decoration: none; border-bottom: 1px solid #bbb; margin-right: 10px; }
.g-sub { max-width: 940px; margin: 38px auto 14px; font-size: 13px; font-weight: 700;
  color: #333; padding-bottom: 6px; border-bottom: 1px solid #c9c9c9; }
.g-grid { max-width: 940px; margin: 0 auto; display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.g-item { display: flex; flex-direction: column; }
.g-label { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
.g-label b { font-size: 12.5px; }
.g-label code { background: #d9d9d9; padding: 0 5px; border-radius: 3px; font-size: 10.5px; }
.g-label span { font-size: 10.5px; color: #666; }
.g-demo { background: #fff; border-radius: 8px; overflow: hidden;
  box-shadow: 0 2px 10px rgba(0,0,0,0.1); padding: 16px; flex: 1; }
.g-demo .page { padding: 0; }
`;

function buildGalleryHtml(suites) {
  const groups = [];
  for (const s of suites) if (!groups.includes(s.group)) groups.push(s.group);

  const parts = [];
  const cssParts = [];
  for (const g of groups) {
    const items = [];
    for (const s of suites) {
      if (s.group !== g) continue;
      const p = s.prefix;
      cssParts.push(`/* ═══ ${s.zh} ${p} ═══ */\n${collectCss(p)}`);
      items.push(
        `<section class="g-item"><div class="g-label"><b>${s.zh} ${s.en}</b>` +
        `<code>${p}-</code><span>${s.desc}</span></div>` +
        `<div class="g-demo"><div class="page ${s.page_class}">` +
        `<div class="section ${p}-section ${p}-header">` +
        `<div class="section-title">项目经历</div>${demoBody(p, true)}` +
        '</div></div></div></section>',
      );
    }
    parts.push(
      `<div class="g-sub" id="${groups.indexOf(g)}">${g} · ${items.length} 套</div>` +
      `<div class="g-grid">${items.join('')}</div>`,
    );
  }

  const nav = groups.map((g, i) => `<a href="#${i}">${g}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>样式画廊 · ${suites.length} 套完整风格</title>
<style>
${GALLERY_SHELL_CSS}
${baseCss()}
${cssParts.join('\n')}
</style>
</head>
<body>
<div class="g-head">
  <h1>样式画廊 · ${suites.length} 套完整风格</h1>
  <p>每套用同一段虚构文案渲染，方便横向比较。切换整套只需改 <code>data/{person}/theme.yaml</code> 的 page / sidebar / main，
  再把各板块的 <code>style:</code> 换成本套前缀；完整清单见 <code>styles/INDEX.md</code>。</p>
  <div class="g-nav">${nav}</div>
</div>
${parts.join('')}
</body>
</html>`;
}

// ──────────────────────────────────────────────────────────────
// HTML：A4 手册
// ──────────────────────────────────────────────────────────────
const SPECIMEN_CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111; }
.sheet {
  width: 210mm; height: 297mm; padding: 11mm 12mm 9mm;
  page-break-after: always; break-after: page;
  display: flex; flex-direction: column; overflow: hidden; background: #fff;
}
.sheet:last-child { page-break-after: auto; break-after: auto; }
.cap { display: flex; align-items: baseline; gap: 10px; padding-bottom: 5px;
  border-bottom: 1px solid #111; margin-bottom: 7mm; flex: 0 0 auto; }
.cap-l { display: flex; align-items: baseline; gap: 7px; }
.cap-no { font-size: 8pt; font-weight: 700; color: #999; font-variant-numeric: tabular-nums; }
.cap-name { font-size: 12pt; font-weight: 700; letter-spacing: -0.01em; }
.cap-name em { font-style: normal; font-weight: 400; color: #777; font-size: 9pt; margin-left: 3px; }
.cap-code { background: #eee; padding: 0 5px; border-radius: 3px; font-size: 8pt; color: #444; }
.cap-desc { margin-left: auto; font-size: 8pt; color: #777; text-align: right; }
.stage { flex: 1 1 auto; overflow: hidden; border: 1px solid #e2e2e2; border-radius: 2px; }
.stage-inner { zoom: 1; height: 100%; }
.stage-inner > .page { padding: 5.5mm 6.5mm; min-height: 100%; }

.cover { padding: 26mm 20mm 14mm; }
.cover-kicker { font-size: 8pt; letter-spacing: 0.34em; color: #999; }
.cover h1 { font-size: 30pt; margin: 4mm 0 3mm; letter-spacing: -0.02em; font-weight: 800; }
.cover-sub { font-size: 9.5pt; color: #555; line-height: 1.7; }
.cover-note { margin-top: 10mm; padding: 5mm 6mm; background: #f7f7f5; border-left: 3px solid #111; }
.cover-note b { font-size: 9pt; }
.cover-note p { margin: 2mm 0 0; font-size: 8.5pt; line-height: 1.85; color: #444; }
.toc { margin-top: 8mm; columns: 3; column-gap: 9mm; }
.toc-col { break-inside: avoid; margin-bottom: 5mm; }
.toc-col h3 { font-size: 9pt; margin: 0 0 2mm; padding-bottom: 1.5mm; border-bottom: 1px solid #ddd; color: #333; }
.toc-col ul { margin: 0; padding: 0; list-style: none; }
.toc-col li { font-size: 8pt; line-height: 1.95; color: #444; }
.toc-col code { background: #f0f0f0; padding: 0 4px; border-radius: 2px; font-size: 7.5pt; color: #555; }
.toc-col em { font-style: normal; color: #999; font-size: 7.5pt; }
.cover-foot { margin-top: auto; font-size: 7.5pt; color: #aaa; letter-spacing: 0.05em; }
`;

const FIT_JS = `
window.__fit = function() {
  const stages = Array.from(document.querySelectorAll('.stage'));
  let shr = 0, grow = 0;
  stages.forEach(st => {
    const inner = st.querySelector('.stage-inner');
    const page = inner.querySelector('.page');
    const H = st.clientHeight - 2;
    const apply = z => {
      const h = H / z;
      inner.style.zoom = z;
      inner.style.height = h + 'px';
      page.style.height = h + 'px';
    };
    const fits = z => { apply(z); return page.scrollHeight <= page.clientHeight + 1; };
    let z = 1;
    if (!fits(1)) {
      while (z > 0.55 && !fits(z - 0.02)) z -= 0.02;
      if (z < 0.999) shr++;
    } else {
      while (z < 1.18 && fits(z + 0.02)) z += 0.02;
      if (z > 1.001) grow++;
    }
    apply(z);
    st.setAttribute('data-z', z.toFixed(2));
  });
  return [shr, grow];
};
`;

function specSheet(idx, s) {
  const p = s.prefix;
  const c = (kind) => `${p}-${kind}`;
  const d = DEMO_MAIN;
  const tags = d.tags.map((t) => tagHtml(p, t)).join('');
  const bullets = d.bullets.map((b) => `<li>${b}</li>`).join('');
  const grid = d.grid.map((g) => `<li>${g}</li>`).join('');
  const skillTags = d.skillTags.map((t) => tagHtml(p, t)).join('');

  return `
<section class="sheet">
  <div class="cap">
    <div class="cap-l">
      <span class="cap-no">${String(idx).padStart(2, '0')}</span>
      <span class="cap-name">${s.zh} <em>${s.en}</em></span>
      <code class="cap-code">${p}-</code>
    </div>
    <div class="cap-desc">${s.desc}</div>
  </div>

  <div class="stage">
   <div class="stage-inner">
    <div class="page ${s.page_class}">

      <div class="section ${c('section')} ${c('header')}">
        <div class="section-title">项目经历</div>

        <div class="entry ${c('card')}">
          <div class="block ${c('block')}">
            <div class="entry-header">
              <span class="entry-title ${c('title')}">${d.title}</span>
              <span class="entry-meta ${c('meta')}">${d.meta}</span>
            </div>
            <div class="entry-sub ${c('sub')}">${d.sub}${tags}</div>
            <div class="entry-body ${c('body')} dot-list"><ul>${bullets}</ul></div>
          </div>

          <div class="block ${c('block')} ${c('metric')}">
            <div class="entry-body ${c('body')}"><ul><li>${d.metric}</li></ul></div>
          </div>

          <div class="block ${c('block')} ${c('grid')}">
            <div class="entry-body ${c('body')}"><ul>${grid}</ul></div>
          </div>

          <div class="block ${c('block')} ${c('quote')}">
            <div class="entry-body ${c('body')}"><p class="block-text">${d.quote}</p></div>
          </div>
        </div>
      </div>

      <div class="section ${c('divider')} ${c('header')}">
        <div class="section-title">实习与成长</div>
        ${entryBlock(p, 'flat')}
        ${entryBlock(p, 'rule')}
      </div>

      <div class="section ${c('section')} ${c('header')}">
        <div class="section-title">技能与其他</div>
        <div class="entry ${c('card')}">
          <div class="block ${c('block')}">
            <div class="entry-body ${c('body')}"><ul><li>${d.skill}</li></ul></div>
            <div class="entry-sub ${c('sub')}">${d.skillSub}${skillTags}</div>
          </div>
        </div>
      </div>

    </div>
   </div>
  </div>
</section>`;
}

function specCover(suites) {
  const groups = [];
  for (const s of suites) if (!groups.includes(s.group)) groups.push(s.group);

  const cols = groups.map((g) => {
    const items = suites.filter((s) => s.group === g);
    const lis = items.map((s) => `<li><code>${s.prefix}-</code> ${s.zh} <em>${s.en}</em></li>`).join('');
    return `<div class="toc-col"><h3>${g} · ${items.length}</h3><ul>${lis}</ul></div>`;
  });

  return `
<section class="sheet cover">
  <div class="cover-top">
    <div class="cover-kicker">RESUME STYLE BOOK</div>
    <h1>简历样式手册</h1>
    <div class="cover-sub">${suites.length} 套完整风格 · 每套 16 个样式文件 · 覆盖 theme / section / item / block / field 五个层级</div>
  </div>

  <div class="cover-note">
    <b>关于本册内容</b>
    <p>所有页面里的项目、数字均为<strong>排版示范用的虚构内容</strong>，与任何真实简历无关；同一段文字在每套风格里重复渲染，只改样式、不改文案，方便直接横向比较。<br>
    每页展示：板块容器与板块标题、分隔装饰、三种条目卡（card / card-flat / card-rule）、四种内容块（block / metric / grid / quote）、以及标题、副标题、元信息、正文、标签五类字段。</p>
  </div>

  <div class="toc">${cols.join('')}</div>

  <div class="cover-foot">resume · styles/ · 由 styles/suites.yaml 自动生成</div>
</section>`;
}

function buildSpecimenHtml(suites) {
  const sheets = suites.map((s, i) => specSheet(i + 1, s)).join('');
  const css = suites.map((s) => `/* ═══ ${s.zh} ${s.prefix} ═══ */\n${collectCss(s.prefix)}`).join('\n');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>简历样式手册 · ${suites.length} 套</title>
<style>
${SPECIMEN_CSS}
${baseCss()}
${css}
</style>
</head>
<body>
${specCover(suites)}
${sheets}
<script>${FIT_JS}</script>
</body>
</html>`;
}

// ──────────────────────────────────────────────────────────────
// HTML：README 精选首屏（拼图）
// ──────────────────────────────────────────────────────────────
const SCREENSHOT_SUITES = ['sw', 'co', 'ed', 'cy', 'paper', 'modern', 'bn', 'dt'];

const SCREENSHOT_CSS = `
@page { size: 1440px 900px; margin: 0; }
* { box-sizing: border-box; -webkit-font-smoothing: antialiased; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
body {
  background:
    radial-gradient(1200px 520px at 78% -12%, rgba(220, 38, 38, 0.075), transparent 60%),
    linear-gradient(180deg, #f6f4ef 0%, #efece5 100%);
  font-family: "Inter", "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #14120f;
}
.s-wrap { width: 1440px; height: 900px; padding: 30px 32px 22px; display: flex; flex-direction: column; }
.s-head { display: flex; align-items: flex-end; justify-content: space-between; padding-bottom: 16px; border-bottom: 1px solid #cbc5b9; flex: 0 0 auto; }
.s-kicker { font-size: 10px; font-weight: 700; letter-spacing: 0.26em; color: #8b8375; margin-bottom: 8px; }
.s-title { font-size: 35px; line-height: 1.05; letter-spacing: -0.035em; font-weight: 800; margin: 0; }
.s-title em { font-style: normal; color: #b91c1c; }
.s-sub { margin: 10px 0 0; font-size: 12.5px; line-height: 1.7; color: #5e574c; max-width: 760px; }
.s-sub code { background: rgba(0,0,0,0.055); padding: 1px 5px; border-radius: 3px; font-size: 11px; }
.s-stats { display: flex; gap: 24px; align-items: flex-end; padding-bottom: 2px; }
.s-stat { text-align: right; }
.s-stat b { display: block; font-size: 25px; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.s-stat span { display: block; margin-top: 5px; font-size: 9px; letter-spacing: 0.12em; color: #8b8375; text-transform: uppercase; }
.s-grid { flex: 1 1 0; height: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 16px 0 14px; min-height: 0; overflow: hidden; }
.s-card { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #fffdf9; border: 1px solid #d8d1c4; border-radius: 9px; overflow: hidden; box-shadow: 0 1px 0 rgba(255,255,255,0.9) inset, 0 6px 18px rgba(61, 48, 28, 0.055); }
.s-cap { display: flex; align-items: baseline; gap: 7px; padding: 8px 10px 7px; border-bottom: 1px solid #e4ded3; flex: 0 0 auto; }
.s-cap b { font-size: 11.5px; letter-spacing: -0.01em; white-space: nowrap; }
.s-cap code { font-size: 9px; color: #8a8171; background: #f0ebe2; padding: 1px 4px; border-radius: 3px; }
.s-cap em { font-style: normal; font-size: 8.5px; color: #a39a8a; margin-left: auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.s-canvas { flex: 1 1 auto; position: relative; overflow: hidden; background: #fff; min-height: 0; }
.s-canvas .page {
  width: 520px; height: auto; min-height: 0; margin: 0 auto; padding: 18px 20px;
  box-shadow: none; zoom: 1; overflow: hidden;
}
.s-mini-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; padding-bottom: 10px; margin-bottom: 12px; border-bottom: 1px solid rgba(128,128,128,0.34); }
.s-mini-name { font-size: 25px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
.s-mini-role { font-size: 9.5px; letter-spacing: 0.08em; color: inherit; opacity: 0.62; padding-bottom: 2px; }
.s-canvas .section { margin-bottom: 0; }
.s-canvas .entry { margin-bottom: 0; }
.s-canvas .entry-body li { margin-bottom: 1px; }
.s-canvas .s-mini-second { margin-top: 12px; }
.s-canvas .s-mini-skills { margin-top: 10px; font-size: 9.5px; line-height: 1.7; color: inherit; opacity: 0.72; }
.s-canvas .s-mini-skills b { color: inherit; font-weight: 700; }
.s-foot { flex: 0 0 auto; display: flex; justify-content: space-between; align-items: center; font-size: 9.5px; color: #8b8375; letter-spacing: 0.04em; }
.s-foot b { color: #3b352c; font-weight: 700; letter-spacing: 0.08em; }
`;

function screenshotCard(s) {
  const p = s.prefix;
  const bullets = [
    '重构多租户检索链路，P95 延迟从 1.8s 降至 240ms',
    '设计 Agent 评测集与回放机制，线上成功率提升 19pp',
  ].map((b) => `<li>${b}</li>`).join('');
  const workBullets = [
    '从 0 搭建 AI 应用交付链路，覆盖 12 条业务线',
    '沉淀 40+ 可复用组件，交付周期缩短 35%',
  ].map((b) => `<li>${b}</li>`).join('');
  return `<figure class="s-card">
  <figcaption class="s-cap"><b>${s.zh}</b><code>${p}-</code><em>${s.fit}</em></figcaption>
  <div class="s-canvas">
    <div class="page ${s.page_class}">
      <div class="s-mini-head">
        <div class="s-mini-name">林知行</div>
        <div class="s-mini-role">AI 应用架构师</div>
      </div>
      <div class="section ${p}-section ${p}-header">
        <div class="section-title">核心项目</div>
        <div class="entry ${p}-card">
          <div class="block ${p}-block">
            <div class="entry-header">
              <span class="entry-title ${p}-title">企业级 Agent 编排平台</span>
              <span class="entry-meta ${p}-meta">2023.04 – 至今</span>
            </div>
            <div class="entry-sub ${p}-sub">技术负责人 · 8 人团队 ${tagHtml(p, 'TypeScript')}${tagHtml(p, 'RAG')}</div>
            <div class="entry-body ${p}-body dot-list"><ul>${bullets}</ul></div>
          </div>
        </div>
      </div>
      <div class="section ${p}-section ${p}-header s-mini-second">
        <div class="section-title">工作经历</div>
        <div class="entry ${p}-card-flat">
          <div class="block ${p}-block">
            <div class="entry-header">
              <span class="entry-title ${p}-title">某头部云厂商 · 高级全栈工程师</span>
              <span class="entry-meta ${p}-meta">2021.07 – 2023.03</span>
            </div>
            <div class="entry-body ${p}-body dot-list"><ul>${workBullets}</ul></div>
          </div>
        </div>
      </div>
      <div class="s-mini-skills"><b>技术栈</b>　TypeScript · React · Node.js · PostgreSQL · pgvector · OpenTelemetry</div>
    </div>
  </div>
</figure>`;
}

function buildScreenshotHtml(suites, width, height) {
  const picked = SCREENSHOT_SUITES
    .map((prefix) => suites.find((s) => s.prefix === prefix))
    .filter(Boolean);
  const fallback = suites.filter((s) => !picked.includes(s)).slice(0, Math.max(0, 8 - picked.length));
  const cards = [...picked, ...fallback].slice(0, 8);
  const css = cards.map((s) => `/* ═══ ${s.zh} ${s.prefix} ═══ */\n${collectCss(s.prefix)}`).join('\n');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>Resume Style Book · ${suites.length} suites</title>
<style>
${SCREENSHOT_CSS.replace('@page { size: 1440px 900px; margin: 0; }', `@page { size: ${width}px ${height}px; margin: 0; }`)}
${baseCss()}
${css}
.s-wrap { width: ${width}px; height: ${height}px; }
</style>
</head>
<body>
<div class="s-wrap">
  <header class="s-head">
    <div>
      <div class="s-kicker">RESUME BUILDER · STYLE BOOK</div>
      <h1 class="s-title">同一份简历，<em>${suites.length} 种专业表达</em></h1>
      <p class="s-sub">只换样式，不换内容。全部风格共享同一套 YAML 协议：改一次 <code>theme.yaml</code> 与板块 <code>style:</code>，整份简历换装。</p>
    </div>
    <div class="s-stats">
      <div class="s-stat"><b>${suites.length}</b><span>完整风格</span></div>
      <div class="s-stat"><b>1,002</b><span>样式库文件</span></div>
      <div class="s-stat"><b>5</b><span>视觉层级</span></div>
    </div>
  </header>
  <div class="s-grid">
    ${cards.map(screenshotCard).join('')}
  </div>
  <footer class="s-foot">
    <span>全 文 字 均 为 虚 构 示 范 · 仅 用 于 排 版 对 比</span>
    <span><b>resume-builder</b> · YAML → HTML → PDF</span>
  </footer>
</div>
<script>
window.__fitCards = function () {
  document.querySelectorAll('.s-canvas').forEach(canvas => {
    const page = canvas.querySelector('.page');
    page.style.zoom = 1;
    page.style.height = 'auto';
    const availH = canvas.clientHeight - 8;
    const availW = canvas.clientWidth - 12;
    const naturalH = page.scrollHeight;
    const naturalW = page.offsetWidth;
    const z = Math.max(0.45, Math.min(1, availH / naturalH, availW / naturalW));
    page.style.zoom = z;
    page.style.height = (availH / z) + 'px';
    canvas.style.background = getComputedStyle(page).backgroundColor;
    canvas.setAttribute('data-z', z.toFixed(3));
  });
  return Array.from(document.querySelectorAll('.s-canvas .page')).map(el => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
    zoom: getComputedStyle(el).zoom,
  }));
};
</script>
</body>
</html>`;
}

// ──────────────────────────────────────────────────────────────
// 浏览器
// ──────────────────────────────────────────────────────────────
function findChrome(explicit) {
  const candidates = [
    explicit,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    '未找到 Chrome / Edge。请安装浏览器，或用 --chrome <path> / PUPPETEER_EXECUTABLE_PATH 指定。',
  );
}

async function launchBrowser(chrome) {
  const puppeteer = (await import('puppeteer-core')).default;
  return puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--font-render-hinting=none',
      '--allow-file-access-from-files',
    ],
  });
}

async function waitForFonts(page) {
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
  }).catch(() => {});
}

async function exportPdf(browser, htmlPath, pdfPath) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load', timeout: 120000 });
  await waitForFonts(page);
  await new Promise((r) => setTimeout(r, 1200));
  const fit = await page.evaluate(() => (typeof window.__fit === 'function' ? window.__fit() : [0, 0]));
  await new Promise((r) => setTimeout(r, 400));
  await page.pdf({
    path: pdfPath,
    format: 'A4',
    printBackground: true,
    margin: { top: '0', bottom: '0', left: '0', right: '0' },
    preferCSSPageSize: true,
  });
  await page.close();
  return fit;
}

async function pdfPageCount(pdfPath) {
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(fs.readFileSync(pdfPath));
  return doc.getPageCount();
}

async function splitPdf(pdfPath, suites, outDir) {
  const { PDFDocument } = await import('pdf-lib');
  fs.mkdirSync(outDir, { recursive: true });
  const src = await PDFDocument.load(fs.readFileSync(pdfPath));
  const made = [];
  const max = Math.min(suites.length, src.getPageCount() - 1);
  for (let i = 0; i < max; i += 1) {
    const s = suites[i];
    const name = `${String(i + 1).padStart(2, '0')}-${s.prefix}-${slug(s.en)}.pdf`;
    const dst = await PDFDocument.create();
    const [copied] = await dst.copyPages(src, [i + 1]);
    dst.addPage(copied);
    fs.writeFileSync(path.join(outDir, name), await dst.save());
    made.push(name);
  }
  return made;
}

async function captureScreenshot(opts, suites) {
  const chrome = findChrome(opts.chrome);
  const html = buildScreenshotHtml(suites, opts.width, opts.height);
  const tmpDir = path.join(PREVIEW, 'screenshot');
  fs.mkdirSync(tmpDir, { recursive: true });
  const htmlPath = path.join(tmpDir, 'gallery-screenshot.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  const outPath = path.resolve(process.cwd(), opts.screenshot);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const browser = await launchBrowser(chrome);
  try {
    const page = await browser.newPage();
    await page.setViewport({
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 2,
    });
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load', timeout: 120000 });
    await waitForFonts(page);
    await new Promise((r) => setTimeout(r, 500));
    await page.evaluate(() => window.__fitCards?.());
    await new Promise((r) => setTimeout(r, 250));
    const overflow = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      bodyHeight: document.body.scrollHeight,
      width: document.documentElement.scrollWidth,
      pages: Array.from(document.querySelectorAll('.s-canvas .page')).map((el) => ({
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        zoom: getComputedStyle(el).zoom,
      })),
    }));
    await page.screenshot({
      path: outPath,
      clip: { x: 0, y: 0, width: opts.width, height: opts.height },
      captureBeyondViewport: false,
    });
    await page.close();
    return { outPath, htmlPath, chrome, overflow };
  } finally {
    await browser.close();
  }
}

// ──────────────────────────────────────────────────────────────
// 交付文件
// ──────────────────────────────────────────────────────────────
function writeReadme(file, suites, pageCount, bookName) {
  const rows = suites.map((s, i) =>
    `| ${String(i + 1).padStart(2, '0')} | \`${s.prefix}-\` | ${s.zh} | ${s.en} | ${s.desc} | ${s.fit} |`,
  ).join('\n');
  const text = `# 简历样式包 · ${suites.length} 套

用同一段虚构文案渲染的排版样张，只改样式不改内容，可直接横向比较。

## 怎么用

1. **先挑**：打开 \`gallery.html\`（浏览器直接开）或 \`${bookName}\`（A4 手册，每套一页）。
2. **换整套**：新建 \`data/{person}/theme.yaml\`，把页面、左栏、右栏都挂上该套主题类：

   \`\`\`yaml
   theme:
     page: [sw-theme]
     sidebar: [sw-theme]
     main: [sw-theme]
   \`\`\`

   再把各板块 YAML 的 \`style:\` 换成本套前缀（\`sw-section\` / \`sw-header\` / \`sw-card\` / \`sw-title\` / \`sw-body\` / \`sw-tag\` …）。
3. **只要某一套**：\`suites/\` 下有单套 PDF，可直接发给别人看。

## 包里有什么

| 路径 | 内容 |
|---|---|
| \`gallery.html\` | 横向对比画廊（2 列卡片） |
| \`specimen.html\` | A4 手册源文件（封面 + ${suites.length} 页样张） |
| \`${bookName}\` | 手册成品，A4 竖版，共 ${pageCount} 页 |
| \`style-book.pdf\` | 同一份手册的英文文件名副本，方便脚本引用 |
| \`suites/\` | 单套拆页 PDF，共 ${suites.length} 份 |
| \`css/\` | 全部样式文件副本，包是自包含的 |
| \`suites.yaml\` | 风格登记表（数据源） |
| \`manifest.json\` | 机器可读清单，含每套文件列表 |
| \`INDEX.md\` | 样式库索引副本 |

## 风格清单

| # | 前缀 | 中文名 | 英文名 | 视觉特征 | 适合投什么 |
|---|---|---|---|---|---|
${rows}

---

所有样张中的人物、项目与数字均为排版示范用的虚构内容，不对应任何真实简历。
`;
  fs.writeFileSync(file, text, 'utf8');
}

function writeManifest(file, suites, pageCount) {
  const data = {
    generated_at: humanTime(),
    total_suites: suites.length,
    pdf_pages: pageCount,
    groups: [],
  };
  for (const s of suites) {
    let group = data.groups.find((g) => g.name === s.group);
    if (!group) {
      group = { name: s.group, suites: [] };
      data.groups.push(group);
    }
    group.suites.push({
      prefix: s.prefix,
      page_class: s.page_class,
      name_zh: s.zh,
      name_en: s.en,
      desc: s.desc,
      fit: s.fit,
      files: suiteFiles(s.prefix),
    });
  }
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

const CAT_DESC = {
  'content-area': '内容区容器',
  zone: '区域（sidebar / main）',
  section: '板块容器',
  item: '条目卡片',
  block: '块级容器',
  field: '字段（标题 / 副标题 / 正文 / 标签 / 徽章）',
  layout: '布局（vertical / horizontal / grid-2 / grid-3）',
  theme: '主题（配色变量 + 页面底色）',
};

function buildIndexText(suites) {
  const cats = Object.keys(CAT_DESC);
  const rows = [];
  for (const cat of cats) {
    for (const name of cssFilesIn(cat)) {
      rows.push({ cat, name: path.basename(name, '.css') });
    }
  }

  const suiteMap = new Map(suites.map((s) => [s.prefix, suiteFiles(s.prefix)]));
  const claimed = new Set([...suiteMap.values()].flat().map((f) => path.basename(f)));
  const functional = rows.filter((r) => !claimed.has(`${r.name}.css`));

  const manifest = {
    generated_by: 'node scripts/style-book.mjs（数据源 styles/suites.yaml）',
    total: rows.length,
    categories: Object.fromEntries(cats.map((c) => [c, rows.filter((r) => r.cat === c).length])),
    suite_count: suites.length,
    suites: suites.map((s) => ({
      group: s.group,
      prefix: s.prefix,
      name_zh: s.zh,
      name_en: s.en,
      style: s.desc,
      fit: s.fit,
      page_class: s.page_class,
      files: suiteMap.get(s.prefix),
      count: suiteMap.get(s.prefix).length,
    })),
    functional: functional.map((r) => `${r.cat}/${r.name}`).sort(),
  };

  const groups = [];
  for (const s of suites) if (!groups.includes(s.group)) groups.push(s.group);

  const L = [];
  const A = (line = '') => L.push(line);
  A('# 样式库索引\n');
  A(`> 共 **${rows.length}** 个样式文件 · **${cats.length}** 个分类 · **${suites.length}** 套完整风格\n`);
  A('> 由 `node scripts/style-book.mjs` 依据 `styles/suites.yaml` 自动生成，不要手改；机器可读版本见 `manifest.json`。\n');
  A('\n## 一、目录结构\n');
  A('```');
  A('styles/');
  for (const c of cats) {
    const n = rows.filter((r) => r.cat === c).length;
    A(`├── ${`${c}/`.padEnd(14, ' ')} ${String(n).padStart(4, ' ')}   ${CAT_DESC[c]}`);
  }
  A('```\n');
  A('\n## 二、加载机制\n');
  A('- **全局加载**：`src/styles.py` 的 `ALWAYS_CSS` 固定加载结构依赖样式（头像 / 布局模式 / 文本高亮 / 图标 / 行内图片）');
  A('- **按需注入**：其余样式只有被 YAML 的 `style: [名称]` 或文本内 `{style:名称}` 引用时，才会写进页面');
  A('- **结论**：样式库可以放心扩充，未引用的文件不产生渲染开销\n');
  A('\n## 三、风格套总览\n');
  A('| 组 | 前缀 | 名称 | 视觉特征 | 适合投什么 | 文件数 |');
  A('|---|---|---|---|---|---|');
  let last = null;
  for (const s of suites) {
    const gname = s.group !== last ? `**${s.group}**` : '';
    last = s.group;
    A(`| ${gname} | \`${s.prefix}-\` | ${s.zh} ${s.en} | ${s.desc} | ${s.fit} | ${suiteMap.get(s.prefix).length} |`);
  }
  A('\n## 四、切换整套风格\n');
  A('**第 1 步**：新建 `data/{person}/theme.yaml`：\n');
  A('```yaml');
  A('theme:');
  A('  page: [sw-theme]      # 页面底色与字体');
  A('  sidebar: [sw-theme]   # 左栏底色');
  A('  main: [sw-theme]      # 右栏底色');
  A('```\n');
  A('**第 2 步**：把各板块 YAML 的 `style:` 换成本套前缀：\n');
  A('```yaml');
  A('section:');
  A('  style: [sw-section, sw-header]   # 板块容器 + 板块标题');
  A('item:');
  A('  style: [sw-card]                 # 可换 sw-card-flat / sw-card-rule');
  A('heading:');
  A('  style: [sw-title]');
  A('body:');
  A('  style: [sw-body, dot-list]       # 可叠加功能样式');
  A('```\n');
  A('想先看效果：`node scripts/style-book.mjs` 会生成 `preview/gallery.html`（横向对比）与 `preview/简历样式手册-*套-*页.pdf`（A4 手册）。\n');
  A('\n## 五、每套的文件骨架\n');
  A('| 层级 | 文件 | 作用 |');
  A('|---|---|---|');
  const skeleton = [
    ['theme', '{p}-theme', '变量、页面 / 左右栏底色、字体族'],
    ['section', '{p}-section', '板块容器：边框、底色、圆角、内距'],
    ['section', '{p}-header', '板块标题：字号、字距、前置图形'],
    ['section', '{p}-divider', '板块分隔装饰'],
    ['item', '{p}-card', '条目卡（主用）'],
    ['item', '{p}-card-flat', '扁平变体：无底无框，适合密集列表'],
    ['item', '{p}-card-rule', '线条变体：单边强调，适合时间线'],
    ['block', '{p}-block', '块容器：内嵌底色 / 边框'],
    ['block', '{p}-metric', '数字强调：套在 `**数字**` 上'],
    ['block', '{p}-quote', '引言 / 结论块'],
    ['block', '{p}-grid', '内容网格：把列表排成 2–3 栏'],
    ['field', '{p}-title', '条目标题'],
    ['field', '{p}-sub', '副标题 / 角色'],
    ['field', '{p}-meta', '时间、地点等元信息'],
    ['field', '{p}-body', '正文列表'],
    ['field', '{p}-tag', '标签'],
  ];
  for (const row of skeleton) A(`| ${row[0]} | \`${row[1]}\` | ${row[2]} |`);
  A('\n## 六、各套文件清单\n');
  for (const g of groups) {
    A(`### ${g}\n`);
    for (const s of suites) {
      if (s.group !== g) continue;
      const files = suiteMap.get(s.prefix);
      A(`**${s.zh} \`${s.prefix}-\`**（${files.length} 个）\n`);
      const bycat = Object.fromEntries(CATS.map((c) => [c, []]));
      for (const f of files) {
        const [cat, name] = f.split('/');
        if (bycat[cat]) bycat[cat].push(path.basename(name, '.css'));
      }
      for (const c of CATS) {
        if (bycat[c].length) A(`- ${c}: \`${bycat[c].sort().join('` `')}\``);
      }
      A('');
    }
  }
  A('\n## 七、命名规范\n');
  A('```');
  A('{前缀}-{层级}            例：ed-section / co-title / sw-tag');
  A('{前缀}-{层级}-{变体}     例：ed-card-flat / co-card-rule / hw-card-rule');
  A('```\n');
  A('**层级词表**：`theme` `section` `header` `divider` `card` `block` `metric` `quote` `grid` `title` `sub` `meta` `body` `tag`\n');
  A('\n## 八、功能样式清单（无风格前缀）\n');
  const bycatFunc = Object.fromEntries(cats.map((c) => [c, []]));
  for (const r of functional) bycatFunc[r.cat].push(r.name);
  for (const c of cats) {
    if (bycatFunc[c].length) A(`- **${c}**（${bycatFunc[c].length}）: \`${bycatFunc[c].sort().join('` `')}\``);
  }
  A('');

  return { indexText: L.join('\n'), manifest };
}

function writeIndex(suites, enabled) {
  const { indexText, manifest } = buildIndexText(suites);
  if (enabled) {
    fs.writeFileSync(path.join(STYLES, 'INDEX.md'), indexText, 'utf8');
    fs.writeFileSync(path.join(STYLES, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }
  return { indexText, manifest };
}

function copyCss(dest) {
  for (const cat of [...CATS, 'content-area', 'zone', 'layout']) {
    const srcDir = path.join(STYLES, cat);
    if (!fs.existsSync(srcDir)) continue;
    const dstDir = path.join(dest, 'css', cat);
    fs.mkdirSync(dstDir, { recursive: true });
    for (const name of fs.readdirSync(srcDir)) {
      if (name.endsWith('.css')) {
        fs.copyFileSync(path.join(srcDir, name), path.join(dstDir, name));
      }
    }
  }
}

// ──────────────────────────────────────────────────────────────
// ZIP（内置实现，零额外依赖）
// ──────────────────────────────────────────────────────────────
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function writeZip(srcDir, zipPath) {
  const rootName = path.basename(srcDir);
  const files = walkFiles(srcDir);
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const file of files) {
    const rel = path.relative(srcDir, file).split(path.sep).join('/');
    const name = `${rootName}/${rel}`;
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = fs.readFileSync(file);
    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const data = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);
    const { time, date } = dosDateTime(fs.statSync(file).mtime);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localChunks.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(centralChunks);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  fs.writeFileSync(zipPath, Buffer.concat([...localChunks, centralBuf, end]));
  return fs.statSync(zipPath).size;
}

// ──────────────────────────────────────────────────────────────
// 主流程
// ──────────────────────────────────────────────────────────────
async function build(opts) {
  const suites = await loadSuites();
  const ts = stamp();
  const outDir = path.resolve(opts.out ?? path.join(OUT, `styles-book-${ts}`));
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`== 1/5 生成 HTML（${suites.length} 套）==`);
  fs.mkdirSync(PREVIEW, { recursive: true });
  const gallery = path.join(PREVIEW, 'gallery.html');
  const specimen = path.join(PREVIEW, 'specimen.html');
  fs.writeFileSync(gallery, buildGalleryHtml(suites), 'utf8');
  fs.writeFileSync(specimen, buildSpecimenHtml(suites), 'utf8');
  console.log('  预览 →', gallery);
  console.log('  预览 →', specimen);

  console.log('== 2/5 导出 PDF ==');
  const rawPdf = path.join(PREVIEW, '简历样式手册.pdf');
  let bookName = 'style-book.pdf';
  let pageCount = 0;
  let pdfPath = rawPdf;
  if (opts.pdf) {
    const chrome = findChrome(opts.chrome);
    const browser = await launchBrowser(chrome);
    try {
      const [shrunk, grow] = await exportPdf(browser, specimen, rawPdf);
      console.log(`  缩放：溢出收缩 ${shrunk} 页，留白放大 ${grow} 页`);
    } finally {
      await browser.close();
    }
    pageCount = await pdfPageCount(rawPdf);
    bookName = `简历样式手册-${suites.length}套-${pageCount}页.pdf`;
    pdfPath = path.join(PREVIEW, bookName);
    fs.renameSync(rawPdf, pdfPath);
    console.log(`  ${pageCount} 页 → ${pdfPath}`);
  } else {
    console.log('  跳过（--no-pdf）');
  }

  console.log('== 3/5 组装交付目录 ==');
  fs.copyFileSync(gallery, path.join(outDir, 'gallery.html'));
  fs.copyFileSync(specimen, path.join(outDir, 'specimen.html'));
  if (opts.pdf && fs.existsSync(pdfPath)) {
    fs.copyFileSync(pdfPath, path.join(outDir, bookName));
    if (bookName !== 'style-book.pdf') {
      fs.copyFileSync(pdfPath, path.join(outDir, 'style-book.pdf'));
    }
    if (opts.split) {
      const made = await splitPdf(pdfPath, suites, path.join(outDir, 'suites'));
      console.log(`  单套 PDF ${made.length} 份`);
    } else {
      console.log('  跳过单套 PDF（--no-split）');
    }
  }
  copyCss(outDir);
  fs.copyFileSync(path.join(STYLES, 'suites.yaml'), path.join(outDir, 'suites.yaml'));
  writeReadme(path.join(outDir, '00-README.md'), suites, pageCount || suites.length + 1, bookName);
  writeManifest(path.join(outDir, 'manifest.json'), suites, pageCount);
  const { indexText, manifest } = writeIndex(suites, opts.index);
  fs.writeFileSync(path.join(outDir, 'INDEX.md'), indexText, 'utf8');
  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`  索引 → ${opts.index ? 'styles/INDEX.md, styles/manifest.json' : '仅输出目录（--no-index）'}`);
  console.log('  目录 →', outDir);

  console.log('== 4/5 压缩 ==');
  const zipPath = `${outDir.replace(/[\\/]+$/, '')}.zip`;
  if (opts.zip) {
    const size = writeZip(outDir, zipPath);
    console.log(`  ${zipPath}（${(size / 1024 / 1024).toFixed(1)} MB）`);
  } else {
    console.log('  跳过（--no-zip）');
  }

  console.log('== 5/5 完成 ==');
  console.log(`风格套 ${suites.length} · 样式文件 ${fs.readdirSync(STYLES, { recursive: true }).filter((f) => String(f).endsWith('.css')).length}`);
  console.log(`成品目录 ${outDir}`);
  return outDir;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`参数错误：${error.message}`);
    console.error('用 --help 查看用法。');
    return 2;
  }
  if (opts.help) {
    console.log(HELP);
    return 0;
  }

  const suites = await loadSuites();
  if (opts.screenshot) {
    const result = await captureScreenshot(opts, suites);
    console.log(`截图 → ${result.outPath}`);
    console.log(`  浏览器 ${result.chrome}`);
    console.log(`  画布 ${opts.width}×${opts.height} @2x = ${opts.width * 2}×${opts.height * 2} PNG`);
    console.log(`  内容高度 ${result.overflow.scrollHeight}px / 画布 ${opts.height}px`);
    console.log(`  卡片内容高度 ${result.overflow.pages.map((p) => `${p.scrollHeight}/${p.clientHeight}`).join(' · ')}`);
    return 0;
  }

  await build(opts);
  return 0;
}

main().then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(error?.stack ?? error);
  process.exitCode = 1;
});
