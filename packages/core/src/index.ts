/**
 * 渲染器公开 API — 插件的其它部分只通过这里使用渲染器。
 *
 * 与 Python 版（src/builder.py + make.py）逐字节一致；PDF / 长图优先用系统
 * Edge/Chrome 渲染（puppeteer-core 驱动，零下载），系统没有浏览器再落可选的
 * playwright 包，都没有时抛带指引的错误。
 */

import { build, listPersons as listPersonDirs, validate } from './builder.ts'
import { exportLongImage, exportPagedPngs, exportPdf } from './pdf.ts'

export interface RenderRequest {
  /** 项目根目录（含 data/ styles/ layouts/ assets/）。 */
  readonly root: string
  /** 版本目录名（data/ 下的子目录）。 */
  readonly person: string
  /** 布局名（layouts/<name>.html），缺省 default。 */
  readonly layout?: string | undefined
  /** 占位符变量（${NAME} 等）；缺省用 process.env。 */
  readonly variables?: Record<string, string> | undefined
}
/** 校验请求。 */
export interface ValidateRequest {
  readonly root: string
  readonly person: string
  readonly layout?: string | undefined
}
/** 渲染成自包含 HTML 字符串。 */
export async function renderHtml(request: RenderRequest): Promise<string> {
  const result = build({
    root: request.root,
    person: request.person,
    layout: request.layout,
    variables: request.variables,
  })
  if (result === null) {
    throw new Error(
      `渲染失败：data/ 下没有版本 ${request.person}，或找不到布局 layouts/${request.layout ?? 'default'}.html`,
    )
  }
  return result.html
}
/** 列出 data/ 下的版本目录（跳过 _ 开头）。 */
export async function listPersons(root: string): Promise<string[]> {
  return listPersonDirs(root)
}
/** 校验；返回问题列表（空数组 = 通过），文案与 Python 版一致。 */
export async function validateProject(request: ValidateRequest): Promise<string[]> {
  return validate(request.root, request.person)
}
/** 出 PDF（优先系统 Edge/Chrome，没有再落可选的 playwright，都没有报指引错误）。 */
export async function renderPdf(request: RenderRequest & { file: string }): Promise<void> {
  await exportPdf(await renderHtml(request), request.file)
}
/** 出长图 PNG（同上）。 */
export async function renderImage(request: RenderRequest & { file: string }): Promise<void> {
  await exportLongImage(await renderHtml(request), request.file)
}

/** 分页 PNG 请求：`pdf` 是先出好的 PDF（分页 PNG 与它逐页对齐）。 */
export interface PagedPngRequest extends RenderRequest {
  /** 已生成的 PDF 路径；分页 PNG 以它的文件名/目录为基准命名。 */
  readonly pdf: string
  /** 每页像素宽度，缺省 1588（A4 794 px × 2）。 */
  readonly width?: number | undefined
  /** 按 DPI 指定清晰度（A4 300 dpi ≈ 2480 px 宽），优先于 width。 */
  readonly dpi?: number | undefined
  /** 输出目录，缺省 PDF 所在目录。 */
  readonly outDir?: string | undefined
}
/**
 * 出分页 PNG：把 PDF 逐页栅格化成 `{base}-page1.png`、`{base}-page2.png`……
 * 分页边界取自 PDF 本身，和打印结果严格对齐；纯 JS + 预编译原生库，零 Python。
 */
export async function renderPagedPngs(request: PagedPngRequest): Promise<string[]> {
  return await exportPagedPngs(request.pdf, {
    width: request.width,
    dpi: request.dpi,
    outDir: request.outDir,
  })
}

export { exportPagedPngs, exportPdf }
export type { PagedPngOptions } from './pdf.ts'

// 测试与内部消费者需要的底层模块（tests 指向 lib/ 构建产物）。
export { build, discoverSections, formatTimestamp, validate, watch } from './builder.ts'
export type { BuildOptions, BuildResult, WatchOptions } from './builder.ts'
export { iconSvg, imageDataUri, mimeType } from './assets.ts'
export { esc, renderInline } from './inline.ts'
export {
  renderBlock,
  renderEntryList,
  renderGroupedList,
  renderSection,
} from './renderer.ts'
export { ALWAYS_CSS, collectStyles, resolveStyleFile, scanStyles } from './styles.ts'
