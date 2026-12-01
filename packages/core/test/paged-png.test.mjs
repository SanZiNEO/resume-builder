/**
 * 分页 PNG：函数级 + CLI 级。
 *
 * 分页 PNG 是「PDF → 逐页栅格化」，所以真实用例需要系统 Chromium（Windows 自带
 * 的 Edge 就够）。没有浏览器的环境自动 skip，不把测试环境差异算成失败。
 *
 * 覆盖：
 *   1. exportPagedPngs 的命名（{base}-page1.png…）、页数、清晰度、非空；
 *   2. renderPagedPngs 公开导出存在；
 *   3. CLI --no-images 时完全不产图片；
 *   4. CLI 默认 build 时同时产出长图与分页 PNG。
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { exportPagedPngs, exportPdf, renderPagedPngs } from '../lib/index.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..', '..')
const cli = path.join(repoRoot, 'packages', 'core', 'lib', 'cli.js')

/** PNG 尺寸（IHDR 里的宽高，大端）。 */
function pngSize(file) {
  const bytes = fs.readFileSync(file)
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${file} 不是 PNG`)
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

/** 没有浏览器时 pdf.ts 的报错文案里一定有这句。 */
function isNoBrowser(output) {
  return output.includes('PDF / 长图渲染需要一个 Chromium 内核的浏览器')
}

/** 一页 HTML（两个显式分页）。 */
const TWO_PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { font-family: system-ui, sans-serif; font-size: 32px; margin: 0 }
  .page { height: 1000px; padding: 40px; page-break-after: always }
  .page:last-child { page-break-after: auto }
</style></head><body>
  <div class="page">第一页：简历分页导出测试</div>
  <div class="page">第二页：分页边界取自 PDF</div>
</body></html>`

/** repo 里能拿来跑 CLI build 的版本目录（私有库是 me，公开库是 demo*）。 */
function pickPerson() {
  for (const candidate of ['me', 'demo', 'demo-showcase']) {
    if (fs.existsSync(path.join(repoRoot, 'data', candidate))) return candidate
  }
  return null
}

test('renderPagedPngs 是公开 API', () => {
  assert.equal(typeof renderPagedPngs, 'function')
  assert.equal(typeof exportPagedPngs, 'function')
})

test('exportPagedPngs：命名、页数、清晰度、非空', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-paged-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const pdfFile = path.join(dir, 'resume-20260101-120000.pdf')

  try {
    await exportPdf(TWO_PAGE_HTML, pdfFile)
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error)
    if (isNoBrowser(message)) return t.skip('本机没有 Chromium 内核浏览器')
    throw error
  }

  const pages = await exportPagedPngs(pdfFile)
  assert.deepEqual(pages.map((file) => path.basename(file)), [
    'resume-20260101-120000-page1.png',
    'resume-20260101-120000-page2.png',
  ])
  for (const file of pages) {
    assert.ok(fs.statSync(file).size > 3000, `${file} 太小，可能被渲染成空白页`)
    const { width, height } = pngSize(file)
    // 默认 1588 px ≈ A4 794 CSS px 的 2 倍；高度按 A4 比例。
    assert.ok(width >= 1580 && width <= 1600, `宽度 ${width} 不在 2 倍 A4 档位`)
    assert.ok(Math.abs(height / width - 1123 / 794) < 0.02, `高宽比 ${height}/${width} 不像 A4`)
  }

  // 300 dpi 档位：A4 宽 8.27in × 300 ≈ 2480 px。
  const hires = await exportPagedPngs(pdfFile, { dpi: 300, baseName: 'hires' })
  const { width } = pngSize(hires[0])
  assert.ok(width >= 2460 && width <= 2500, `300 dpi 宽度 ${width} 不对`)
})

test('CLI --no-images：不产长图也不产分页 PNG', (t) => {
  const person = pickPerson()
  if (person === null) return t.skip('data/ 下没有可构建的版本目录')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-cli-skip-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const result = spawnSync(process.execPath, [cli, 'build', '--person', person, '--no-pdf', '--no-images', '--out', dir], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, `CLI 退出码 ${result.status}\n${result.stdout}\n${result.stderr}`)
  const files = fs.readdirSync(dir)
  assert.ok(files.some((name) => name.endsWith('.html')), '应当产出 HTML')
  assert.deepEqual(files.filter((name) => name.endsWith('.png')), [], '--no-images 不应产出任何 PNG')
})

test('CLI 默认 build：长图与分页 PNG 一起产出', (t) => {
  const person = pickPerson()
  if (person === null) return t.skip('data/ 下没有可构建的版本目录')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-cli-full-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const result = spawnSync(process.execPath, [cli, 'build', '--person', person, '--out', dir], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  const output = `${result.stdout}\n${result.stderr}`
  if (isNoBrowser(output)) return t.skip('本机没有 Chromium 内核浏览器')
  assert.equal(result.status, 0, `CLI 退出码 ${result.status}\n${output}`)

  const files = fs.readdirSync(dir)
  assert.ok(files.some((name) => name.endsWith('.pdf')), '应当产出 PDF')
  assert.ok(files.some((name) => name.endsWith('-long.png')), '应当产出长图')
  const page1 = files.find((name) => name.endsWith('-page1.png'))
  assert.ok(page1 !== undefined, `没有 -page1.png：${files.join(', ')}`)
  assert.ok(fs.statSync(path.join(dir, page1)).size > 3000, '-page1.png 是空文件或空白图')
  assert.ok(!files.some((name) => name.endsWith('-page0.png')), '页码从 1 开始，不该有 page0')
})
