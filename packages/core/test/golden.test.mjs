/**
 * 渲染器黄金测试：TS 渲染器必须和原 Python 渲染器**逐字节一致**。
 *
 * 黄金产物由原 Python 渲染器生成（每份渲染两遍确认稳定），覆盖：
 *   · 插件自带模板的 me（`fixtures/template-project`，公私两库都有）；
 *   · 本仓库私有版本 me 的 4 种布局 + 示例版本 proto（只有私有库有，见下）。
 *
 * ── 公私两库自适应 ─────────────────────────────────────────────
 * 同一份测试要同时跑在私有库和公开库，不改代码：
 *   · `data/` 下有 `me`（私有库）→ 跑 repo-me-* 与 repo-proto 的黄金比对；
 *   · 没有 `me`（公开库）→ 改跑公开 demo 数据（demo / demo-showcase）：
 *       断言可渲染、两次渲染完全一致、样式真的注入；
 *       如果旁边还有对应的 `golden/public-<version>-default.html`，就顺带逐字节比对。
 * 公开库保留自己的 `data/demo*` / `data/proto`，内容和私有库不同，所以不能拿
 * 私有库的黄金产物去卡它。
 *
 * 跑法（先构建）：
 *   pnpm build && pnpm test
 */
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { renderHtml } from '../lib/index.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..', '..')
const templateData = path.resolve(here, 'fixtures', 'template-project', 'data')
const goldenDir = path.join(here, 'golden')

/** 私有库的版本目录名；公开库没有它。 */
const PRIVATE_PERSON = 'me'

/** 公开库可用的示例版本（按优先级）。 */
const PUBLIC_PERSONS = ['demo', 'demo-showcase', 'demo-fe-lead', 'proto']

// 模板 golden 的项目根：测试夹具只保留模板 data，styles/layouts/assets 与仓库根
// 是同一棵树（归档时已校验），测试时在临时目录拼回去，避免在仓库里复制 1000+ 份样式。
const templateRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-template-'))
for (const dir of ['styles', 'layouts', 'assets']) {
  fs.cpSync(path.join(repoRoot, dir), path.join(templateRoot, dir), { recursive: true })
}
fs.cpSync(templateData, path.join(templateRoot, 'data'), { recursive: true })
after(() => fs.rmSync(templateRoot, { recursive: true, force: true }))

/** 换行符与样式段归一化：黄金产物是 Python 在 Windows 上写的（文本模式 \r\n）。 */
const normalize = (text) => text
  .replace(/\r\n/g, '\n')
  .replace(/<style>[\s\S]*?<\/style>/g, '<style>/* css */</style>')

/** 与黄金产物逐字节比对（样式段剥掉：样式库是独立演进的资产，不归渲染器测试管）。 */
async function assertMatchesGolden(testCase) {
  const expected = fs.readFileSync(path.join(goldenDir, `${testCase.name}.html`), 'utf8')
  const actual = await renderHtml({
    root: testCase.root,
    person: testCase.person,
    layout: testCase.layout,
  })
  // 剥掉样式段后仍保留一条底线断言：样式必须真的注入了，否则说明渲染器把 styles/ 丢了。
  assert.ok(
    /<style>[\s\S]{1000,}<\/style>/.test(actual),
    '样式段为空或过短，渲染器可能没注入 styles/',
  )
  const expectedText = normalize(expected)
  const actualText = normalize(actual)
  if (actualText === expectedText) return
  const at = [...expectedText].findIndex((character, index) => character !== actualText[index])
  assert.fail(
    `输出不一致：长度 ${actualText.length} vs ${expectedText.length}，首个差异在第 ${at} 个字符\n` +
    `期望: ${JSON.stringify(expectedText.slice(Math.max(0, at - 80), at + 120))}\n` +
    `实际: ${JSON.stringify(actualText.slice(Math.max(0, at - 80), at + 120))}`,
  )
}

// RESUME_GOLDEN_FORCE_PUBLIC=1 可以在私有库里模拟公开库（验证自适应分支，
// 不用真的搬走 data/me，也不改公开库）。
const hasPrivateData = process.env.RESUME_GOLDEN_FORCE_PUBLIC !== '1'
  && fs.existsSync(path.join(repoRoot, 'data', PRIVATE_PERSON))

/** 私有库的黄金用例（repo-me-* / repo-proto）。 */
const PRIVATE_CASES = [
  { name: 'repo-me-default', root: repoRoot, person: PRIVATE_PERSON, layout: undefined },
  { name: 'repo-me-two-column', root: repoRoot, person: PRIVATE_PERSON, layout: 'two-column' },
  { name: 'repo-me-timeline', root: repoRoot, person: PRIVATE_PERSON, layout: 'timeline' },
  { name: 'repo-me-portfolio', root: repoRoot, person: PRIVATE_PERSON, layout: 'portfolio-grid' },
  { name: 'repo-proto-default', root: repoRoot, person: 'proto', layout: undefined },
]

if (hasPrivateData) {
  for (const testCase of PRIVATE_CASES) {
    if (!fs.existsSync(path.join(repoRoot, 'data', testCase.person))) continue
    test(`${testCase.name}：渲染结果与 Python 版一致`, async () => {
      await assertMatchesGolden(testCase)
    })
  }
} else {
  // 公开库：没有私有黄金产物，改验「同一份数据两次渲染完全一致」。
  const person = PUBLIC_PERSONS.find((candidate) => fs.existsSync(path.join(repoRoot, 'data', candidate)))
  if (person === undefined) {
    test('public-demo：仓库里没有可渲染的示例数据', { skip: 'data/ 下既没有 me 也没有 demo*' }, () => {})
  } else {
    test(`public-${person}-default：可渲染、稳定、样式已注入`, async () => {
      const first = await renderHtml({ root: repoRoot, person })
      const second = await renderHtml({ root: repoRoot, person })
      assert.equal(first, second, '两次渲染结果不一致（渲染器有随机性/时间依赖）')
      assert.ok(/<style>[\s\S]{1000,}<\/style>/.test(first), '样式段为空或过短，渲染器可能没注入 styles/')
      assert.ok(first.includes('<html'), '输出不像完整 HTML')

      // 有对应公开黄金产物就顺带比一次（没有就只做上面的稳定性断言）。
      const publicGolden = path.join(goldenDir, `public-${person}-default.html`)
      if (fs.existsSync(publicGolden)) {
        const expected = fs.readFileSync(publicGolden, 'utf8')
        assert.equal(normalize(first), normalize(expected), `与 ${path.basename(publicGolden)} 不一致`)
      }
    })
  }
}

// 模板 golden 公私两库都有（data 是随 core 发布的测试夹具）。
test('template-me-default：渲染结果与 Python 版一致', async () => {
  await assertMatchesGolden({ name: 'template-me-default', root: templateRoot, person: 'me', layout: undefined })
})
