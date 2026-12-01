# Resume Builder

**和 AI 聊出一份好简历，而不是手工调模板。**

这不是又一个“简历生成器”。它是一条完整的人机协作写简历工作流：

- **人**只需要和 AI 聊天；
- **AI**负责做简历顾问、管理素材记忆、编写和组合样式；
- **确定性工具**负责把内容稳定导出为高颜值成品。

![AI 顾问对话与实时预览](docs/ai-chat-demo.jpg)

> 左栏对话，右栏实时预览。AI 只改 YAML 与 CSS，成品由同一套渲染引擎生成。

## 它怎么运转

```text
你 ──聊天──▶ AI 简历顾问 ──读写──▶ data/{person}/*.yaml
                                      │        └─ reference: 访谈原话 / 数字口径 / 红线
                                      ▼
                            packages/core 确定性渲染
                                      │
              HTML · A4 PDF · 高清长图 · 分页 PNG（300dpi 档位）
```

## 为什么这是架构优势，而不是复杂度

### 54 套风格、1,002 个原子样式 CSS：给 AI 的武器库，不是给人的模板货架

`styles/` 下有 **54 套完整风格**、**1,002 个原子样式 CSS**，按 `section` / `item` / `block` / `field` / `theme` 等 8 类组织。

它不是让人一套套试的模板库，而是给 AI 的样式武器库：

- AI 先读 `styles/INDEX.md` 或 `styles/manifest.json`，按岗位气质选一套 suite；
- 再按板块、条目、字段叠加原子样式，自由组合；
- 不够用就新增 CSS，并在 `styles/suites.yaml` 登记，继续扩展。

内容 YAML 只引用样式名，**视觉与内容彻底解耦**；换风格不改一个字。

### `reference:` 同文件记忆区 + 构建期截断：AI 不失忆，也不瞎编

AI 写简历最怕两件事：失忆和编造。每个 YAML 底部都自带 `reference:` 区域，沉淀访谈原话、数据口径、红线、待确认事项和面试展开点。

构建时从顶层 `reference:` 整段截断，成品 HTML / PDF / PNG 里一个字符都不会出现。

记忆贴着模块走：改教育就读教育文件的记忆，改项目就读项目文件的记忆。AI 不需要一个全局笔记，也不会把内部备注印进简历。

### 环境变量隐私隔离：真实联系方式不落盘、不进上下文

`personal.yaml` 只写 `${NAME}`、`${PHONE}`、`${EMAIL}` 三个占位符。真实值由构建入口从环境变量注入，仓库、git 历史、对话上下文里都只有占位符。

换人使用时只改环境变量，不改 YAML。安全边界做在协议层，而不是靠“记得别提交”。

### 顾问式逐块共创：`AGENTS.md` 是工作协议，不是项目说明书

根目录 `AGENTS.md` 不是给 AI 讲项目结构的，是给 AI 的岗位说明书：**简历顾问，不是项目工程师**。它规定：

- 不问卷、不抛问题列表，顺着用户当前想改的模块聊；
- 先把方向、口径和数字来源聊清楚，再动笔；
- 先给判断 / 草稿，和用户确认后才写入 YAML；
- 一个 YAML 一个 YAML 来，不一次性收集完整简历再统一生成；
- `skills`、`summary`、`personal` 等总结类内容最后处理；
- 按 JD 投递时，先确认“标准通用简历”，复制副本再改，不动母版。

这套协议让 AI 的注意力始终在“把真实经历写清楚”，而不是“把流程走完”。

### 纯 JS/TS 确定性引擎 + 一键全形态导出

`packages/core` 是零 Python 依赖的纯 TS 渲染核心：YAML → HTML → A4 PDF / 长图 / 分页 PNG。浏览器只负责无头打印与截图（系统 Edge / Chrome，`puppeteer-core` 驱动，不下载浏览器），排版和数据变换是确定性的，不靠 AI 即兴生成 HTML。

同一份语义 YAML，一条命令全出：

- `build`：HTML + A4 PDF + 高清长图 + 分页 PNG（支持 300dpi 档位，A4 约 2480px 宽）；
- `watch`：监听 `data/{person}/` 的 YAML，改完自动重建；
- `styles`：扫描 `styles/suites.yaml`，生成 54 套样式手册。

分页 PNG 与 PDF 逐页对齐，不是“截一张长图再硬切”。

## 同一份内容，三种气质

下面三张都是 `data/demo-showcase/` 的同一份内容底稿。只换 `theme.yaml` 与板块 / 字段的 `style`，不改一个字；这就是“内容与视觉解耦”的直接结果。

| 极简瑞士 `sw` | 杂志编辑 `ed` | 双色调创意 `dt` |
|:---:|:---:|:---:|
| <img src="docs/showcase-modern.png" width="260" alt="极简瑞士风简历成品"> | <img src="docs/showcase-editorial.png" width="260" alt="杂志编辑风简历成品"> | <img src="docs/showcase-creative.png" width="260" alt="双色调创意风简历成品"> |
| 网格、留白、瑞士红方点；黑白打印也清楚 | 纸感底、衬线标题、编辑式分栏；适合内容与品牌岗 | 深紫 + 酸性黄绿、双彩竖条；高记忆点，适合创意与设计岗 |

> 演示数据全虚构；截图里的姓名、电话、邮箱是环境变量注入后的演示值，仓库里只有占位符。

## 54 套风格，先看一页画廊

![样式手册首屏：54 套风格横向对比](docs/style-book-preview.png)

同一份简历，54 种专业表达。`styles/suites.yaml` 是唯一登记表：每套风格 16 个文件，按 `prefix` 组织；`INDEX.md`、`manifest.json`、画廊和 PDF 都从它生成。

```bash
node make.mjs styles
```

产物在 `output/styles-book-{时间戳}/`：`gallery.html`、A4 `style-book.pdf`、54 套单页 PDF、`INDEX.md`、`manifest.json` 和全部 CSS 副本。只想快速看 HTML 可加 `--no-pdf`。

## 两条上手路径

只想把简历改好：走方式 A。想把仓库交给 AI 编程助手、自己掌控构建：走方式 B。

### 方式 A：DSH 桌面插件（推荐，零命令行）

包名：**`dsh-resume-sp`**。

- 安装：桌面版 `Plugins → Add plugin`，填 `dsh-resume-sp`（或 tarball 路径）；命令行环境也可 `dsh plugin --profile <profile> add dsh-resume-sp`。
- 首次进入「简历模式」：选择项目目录；默认 `~/.dsh/resume`，插件会把随包模板自动铺好，`data/`、`styles/`、`layouts/` 一次到位。
- 开箱即聊：左栏说需求，右栏实时预览；AI 改完 YAML，几秒内刷新，不用手动 build。
- 一键导出：让 AI 调 `export`，可选 `html` / `pdf` / `image` / `pages` / `all`；`all` 一次出 HTML、PDF、长图和分页 PNG。

适合：只想改简历、不想碰命令行的人。

### 方式 B：本地 CLI + 任意 AI 编程助手

适合：想把仓库交给 Claude Code / Codex / Cursor，自己掌控构建与产物的人。

环境要求：

- Node.js >= 20（当前在 24.x 验证）
- pnpm
- 系统已安装 Edge 或 Chrome（Windows 自带 Edge 即可）
- 不需要 Python；不需要手动 `playwright install`

安装与构建：

```bash
pnpm install
pnpm -r build
```

> 只跑 CLI / 渲染核心时，也可以只 `pnpm --filter @resume/core build`。

导出前注入联系方式（只影响 `personal.yaml` 的占位符）：

```powershell
$env:NAME="你的姓名"; $env:PHONE="13800000000"; $env:EMAIL="you@example.com"
```

```bash
export NAME="你的姓名" PHONE="13800000000" EMAIL="you@example.com"
```

然后：

```bash
# 校验 + 完整构建
node make.mjs validate --person demo-showcase
node make.mjs build --person demo-showcase

# 常驻监听，改 YAML 自动重建（Ctrl+C 退出）
node make.mjs watch --person demo-showcase

# 生成样式手册
node make.mjs styles
```

产物在 `output/demo-showcase-{时间戳}/`：`.html`、`.pdf`、`-long.png`、`-page1.png`、`-page2.png`……

> 把仓库交给 AI 编程助手时，先让它读根目录 `AGENTS.md`，然后直接说“帮我改简历”；不要让它先介绍项目结构。

## 架构与目录

单主干 Monorepo：根目录是唯一事实源。`packages/core` 不依赖 UI；CLI 和 DSH 插件都调用同一个渲染核心，所以预览、构建、导出的排版一致，不会出现“预览好看、导出错位”。

```text
resume-builder/
├── make.mjs                 # 子命令转发：validate / build / watch / styles
├── packages/
│   ├── core/                # @resume/core：YAML → HTML、校验、PDF / 长图 / 分页 PNG
│   └── dsh-plugin/          # dsh-resume-sp：DSH host + 简历顾问 preset + 预览 / 导出
├── styles/                  # 54 套风格、1,002 个原子样式；suites.yaml 是登记表
├── layouts/                 # A4 页面布局
├── assets/                  # 图标与图片
├── data/
│   └── demo-showcase/       # 全虚构演示简历（11 个 YAML）
├── docs/                    # README 截图
├── scripts/                 # style-book.mjs：样式手册生成
├── AGENTS.md                # 简历顾问工作协议
└── output/                  # 构建产物（不追踪）
```

- `make.mjs` 只做转发，真正实现在 `packages/core/lib/cli.js`；没构建过会提示先 `pnpm -r build`。
- `packages/dsh-plugin` 把 `@resume/core` 构建进自己的 `lib/`，插件运行时不需要 Python 或额外渲染服务。
- `styles/`、`layouts/`、`assets/` 在仓库根共享，CLI 与插件看到的是同一套视觉资产。

## 协议速查

一份简历 = `data/{person}/` 一个目录。除全局的 `theme.yaml` 外，顶层 YAML 是一个板块；子目录是一个 collection（文件夹是板块，文件是条目）。

| `type` | 用途 |
|---|---|
| `block` | 单段文本，如自我评价、个人简介 |
| `entry-list` | 条目列表，如教育、实习、项目、技能 |
| `grouped-list` | 分组列表，如技能分类 |

常用字段：

```text
order / zone / title / style
items / blocks / groups
heading / meta / sub / body / tags / link
```

`zone` 由布局里的 `{zone:...}` 占位符决定，常用 `main` / `sidebar` / `header`。

<details>
<summary>展开：最小 YAML 示例、行内语法、样式引用规则</summary>

### 最小板块

```yaml
# data/demo-showcase/education.yaml
type: entry-list
order: 10
zone: sidebar
title: 教育背景
style: [sw-section, sw-header]

items:
  - heading: 东南理工大学 · 软件工程
    sub: 本科 · 2016.09 – 2020.06
    body:
      - GPA 3.8/4.0，专业前 5%
      - 全国大学生软件创新大赛华东赛区一等奖（2019）

reference:
  口径: 教育只保留学校、专业、GPA、排名和一个竞赛。
  红线: 不虚构奖项，不写没有证据的称号。
```

`reference:` 之后的内容构建时会被截断，不参与渲染。

### collection（一个文件夹 = 一个板块）

```text
data/{person}/projects/
├── _meta.yaml       # 板块标题、order、zone
├── agentflow.yaml   # 一个条目
└── evalops.yaml     # 一个条目
```

```yaml
# data/{person}/projects/_meta.yaml
title: 项目经历
order: 20
zone: main
style: [sw-section, sw-header]
```

### 行内语法

```text
**加粗**        *斜体*        ==高亮==        `代码`
[文字](https://example.com)        ~~删除~~
{style:名称}文本{/style}        {icon:phone}
![图片](assets/images/demo.png)
```

### 样式引用

- 任意会生成容器的 YAML 对象都可以写 `style: [名称1, 名称2]`，多个样式叠加生效。
- 解析器按文件名在 `styles/**` 下查找 `<名称>.css`，不区分类别目录。
- `theme.yaml` 给 `page` / `sidebar` / `main` 指定主题 class，走同一套样式解析。
- 某份简历需要私有样式时，新建 `styles/<category>/<person>-custom.css`，用 `style: [<person>-custom]` 引用；不要改共享库文件。

</details>

## 常见问题

| 问题 | 处理 |
|---|---|
| PDF / 长图提示找不到浏览器？ | 导出按 Edge（Windows 自带）→ Chrome → macOS / Linux 的顺序探测；装一个即可。`puppeteer-core` 只做驱动，不下载浏览器；也可选装 `playwright` 作为兜底。都没有时 HTML 仍会生成，双击打开后 `Ctrl+P` 另存 PDF。 |
| 真实姓名 / 电话会不会进 git 或对话？ | 不会。`personal.yaml` 只写 `${NAME}` / `${PHONE}` / `${EMAIL}`；构建时从环境变量注入，未设置的变量保留占位符并警告。真实值只在构建进程环境和最终成品里。 |
| A4 总是多出半页，怎么压到一页？ | 先删弱证据、合并同类 bullet；再给板块叠 `compact`，或换更紧凑的 suite / theme；布局可用 `--layout two-column` 等。构建后看 `-page1.png` 确认分页，别把字号压到不可读。 |
| 想加一套新风格？ | 在 `styles/<category>/` 放好 16 个文件，在 `styles/suites.yaml` 增加 `prefix` / `page_class` / `zh` / `en` / `desc` / `fit`，再跑 `node make.mjs styles` 重新生成 `INDEX.md`、`manifest.json`、画廊和 PDF。生成物不要手改。 |
| 只想给某份简历加一个私有样式？ | 新建 `styles/<category>/<person>-custom.css`，在 YAML 里 `style: [<person>-custom]`；不要改共享库文件。 |

## License

[MIT](LICENSE)
