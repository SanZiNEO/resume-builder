/** watch：首次立即构建；YAML mtime 变化后自动重建；Ctrl+C / AbortSignal 能退出。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { watch } from '../lib/index.js'
import { tempProject } from './fixtures.mjs'

const LAYOUT = [
  '<!doctype html><html><head><title>{title}</title><style>{styles}</style></head>',
  '<body>{zone:main}</body></html>',
].join('')

async function waitFor(check, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`等待超时（${timeoutMs}ms）`)
}

function outputHtml(root) {
  const dir = path.join(root, 'out')
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.html'))
  if (files.length === 0) return ''
  return fs.readFileSync(path.join(dir, files.sort().at(-1)), 'utf8')
}

test('watch：首次构建 + YAML 变化自动重建 + abort 退出', async (t) => {
  const root = tempProject(t, {
    'layouts/default.html': LAYOUT,
    'data/me/summary.yaml': 'type: block\ncontent: 第一版\n',
  })
  const controller = new AbortController()
  const running = watch({
    root,
    person: 'me',
    interval: 0.05,
    outputDir: path.join(root, 'out'),
    signal: controller.signal,
  })

  try {
    await waitFor(() => outputHtml(root).includes('第一版'))

    const file = path.join(root, 'data', 'me', 'summary.yaml')
    fs.writeFileSync(file, 'type: block\ncontent: 第二版\n')
    const future = new Date(Date.now() + 5000)
    fs.utimesSync(file, future, future)

    await waitFor(() => outputHtml(root).includes('第二版'))
    assert.ok(!outputHtml(root).includes('第一版'))
  } finally {
    controller.abort()
  }

  await running
})
