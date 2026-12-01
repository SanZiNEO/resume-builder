#!/usr/bin/env node
/**
 * 简历项目的渲染入口（原来是 Python 的 make.py，现在走 Node）。
 *
 * 渲染器本体在 `packages/core/src/`（TypeScript），构建产物是
 * `packages/core/lib/cli.js` —— 这里只是转发。
 *
 * 用法：
 *   node make.mjs validate --person me
 *   node make.mjs build --person me
 *   node make.mjs build --person me --layout two-column --no-pdf --no-images
 *   node make.mjs watch --person me --layout two-column --interval 1.0
 *   node make.mjs styles --no-pdf            （样式手册，转发给 scripts/style-book.mjs）
 *
 * 没构建过就先：
 *   pnpm install && pnpm --filter @resume/core build
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// styles 子命令不是渲染命令，交给样式手册脚本（参数原样转发，退出码透传）。
if (process.argv[2] === 'styles') {
  const script = fileURLToPath(new URL('./scripts/style-book.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script, ...process.argv.slice(3)], { stdio: 'inherit' })
  process.exit(result.status ?? 1)
}

const entry = new URL('./packages/core/lib/cli.js', import.meta.url)

try {
  await import(entry.href)
} catch (error) {
  console.error('找不到渲染器构建产物。先构建一次：')
  console.error('  pnpm install && pnpm --filter @resume/core build')
  console.error(`（${String(error?.message ?? error)}）`)
  process.exit(1)
}
