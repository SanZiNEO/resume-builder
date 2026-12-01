/**
 * 构建配置：两个入口各自出一个 ESM 文件到 lib/。
 *   src/index.ts → lib/index.js / lib/index.d.ts （公开 API）
 *   src/cli.ts   → lib/cli.js   / lib/cli.d.ts   （命令行入口，make.mjs 转发到这里）
 *
 * 运行时依赖（yaml、puppeteer-core）由 package.json 声明，tsdown 默认 external。
 */
import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/cli.ts'],
  outDir: 'lib',
  format: 'esm',
  platform: 'node',
  target: 'es2023',
  clean: true,
  dts: true,
  // 产物名固定为 .js / .d.ts（package.json exports 与 make.mjs 都按这个名字找）。
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  // puppeteer-core / pdfjs-dist / @napi-rs/canvas 是运行时依赖（PDF、长图、分页 PNG）；
  // playwright 是可选兜底，允许没装。
  deps: {
    neverBundle: ['puppeteer-core', 'playwright', 'pdfjs-dist', '@napi-rs/canvas'],
  },
})
