/**
 * 组装并打包 workspace-template.tgz（随包发布的简历项目模板）。
 *
 * 仓库里模板分成两半：
 *   - 插件自己的 `workspace-template/data`（示例 YAML，跟着插件一起演进）；
 *   - 仓库根目录的 `styles/`、`layouts/`、`assets/`、`AGENTS.md`（和桌面版、
 *     命令行共用同一份，不在这里再存一份副本——以前复制的那份早就和根目录漂移了）。
 *
 * 打包时在系统临时目录里临时拼出完整结构，再打成「包内顶层就是
 * data/styles/layouts/assets/AGENTS.md」的 tgz：运行时 `ensureWorkspace` 用系统
 * tar 按缺项提取，条目名不能带 ./ 前缀，GNU tar 与 bsdtar（Windows/macOS）的
 * 按名提取行为才一致。
 *
 * 注意：Windows 上必须用 System32 自带的 bsdtar（和运行时 `tarCommand()` 的
 * 选择一致），不能用 PATH 里可能的 msys GNU tar——它被 node 直接拉起时传绝对
 * Windows 路径会莫名失败（实测见 dsh-pin.txt「template」条）。
 */
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const repoRoot = path.resolve(pkgRoot, '..', '..')
const templateData = path.join(pkgRoot, 'workspace-template', 'data')
const out = path.join(pkgRoot, 'workspace-template.tgz')

/** 模板顶层条目：插件自带 data + 仓库根共用的资源。 */
const SHARED_FROM_REPO = ['styles', 'layouts', 'assets', 'AGENTS.md']

const systemTar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
const tar = process.platform === 'win32' && existsSync(systemTar) ? systemTar : 'tar'

if (!existsSync(templateData)) {
  console.error(`打包模板失败：找不到插件自带的示例数据 ${templateData}`)
  process.exit(1)
}
const missing = SHARED_FROM_REPO.filter((item) => !existsSync(path.join(repoRoot, item)))
if (missing.length > 0) {
  console.error(`打包模板失败：仓库根缺少 ${missing.join('、')}（请在简历仓库根目录执行）`)
  process.exit(1)
}

const stage = mkdtempSync(path.join(os.tmpdir(), 'dsh-resume-template-'))
rmSync(out, { force: true })

try {
  cpSync(templateData, path.join(stage, 'data'), { recursive: true })
  for (const item of SHARED_FROM_REPO) {
    cpSync(path.join(repoRoot, item), path.join(stage, item), { recursive: true })
  }

  const result = spawnSync(tar, ['-czf', out, 'data', 'styles', 'layouts', 'assets', 'AGENTS.md'], {
    cwd: stage,
    stdio: 'inherit',
  })
  if (result.error !== undefined) {
    console.error('打包模板失败：无法启动 tar ——', result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error(`打包模板失败：tar 退出码 ${result.status}`)
    process.exit(1)
  }
} finally {
  rmSync(stage, { recursive: true, force: true })
}

console.log(`workspace-template.tgz 打包完成：${out}`)
