# Resume Builder

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6.svg)](https://www.typescriptlang.org/)

一套面向 AI 协作的开源简历生成工具。你只需要和任意 AI（Codex、Claude Code、Cursor 等）自然聊天，把经历用大白话说清楚，AI 会负责结构化整理、挑选与组合样式、检查分页排版，并输出 HTML、A4 PDF、高清长图与分页 PNG。

![Resume Builder 封面：专属 AI 简历顾问、排版样式全包、兼容常见电脑 AI 与多岗位副本管理](docs/cover-2x1.png)

## 效果展示

以下 9 份简历全部来自同一份示例数据（`data/demo-showcase/`），**正文零修改**，仅切换样式与布局即可生成不同气质的单页 A4 成品：

| 极简瑞士（`sw`） | 杂志编辑（`ed`） | 双色调（`dt`） |
| :---: | :---: | :---: |
| ![极简瑞士风格成品](docs/showcase-modern.png) | ![杂志编辑风格成品](docs/showcase-editorial.png) | ![双色调风格成品](docs/showcase-creative.png) |

| 便当盒（`bn`） | 侘寂（`wb`） | 报纸活字（`np`） |
| :---: | :---: | :---: |
| ![便当盒风格成品](docs/showcase-bento.png) | ![侘寂风格成品](docs/showcase-wabi.png) | ![报纸活字风格成品](docs/showcase-newsprint.png) |

| 包豪斯（`bh`） | 孟菲斯（`mp`） | 孔版印刷（`rs`） |
| :---: | :---: | :---: |
| ![包豪斯风格成品](docs/showcase-bauhaus.png) | ![孟菲斯风格成品](docs/showcase-memphis.png) | ![孔版印刷风格成品](docs/showcase-risograph.png) |

内置 **54 套完整风格、999 个原子 CSS 样式**，支持一键生成样式手册与预览画廊：

![样式库精选风格画廊](docs/style-book-preview.png)

> 想看完整的人机协作过程？[查看真实 AI 顾问多轮对话实录（无码完整版）](docs/ai-chat-demo.png)

## 核心特性

- **聊天即改简历，不挑模型**：内置 `AGENTS.md` 顾问协议，你不用懂 YAML、CSS 或排版，任意主流或轻量 AI 都能以简历顾问身份逐块挖掘经历、改写表达并完成导出。
- **HTML 人机共读中间层，所见即 PDF 所得**：构建先产出结构清晰的 HTML（内联生效 CSS），再由无头浏览器打印为 PDF——HTML 是什么样，PDF 就是什么样；遇到分页溢出或留白失衡时，AI 可直接读取 HTML 定位具体样式规则并精准修正，不必对着截图盲猜。
- **`reference:` 自由记忆区，绝不进正文**：每个 YAML 底部都可以用任意格式在 `reference:` 下记录访谈原话、数据口径、未核实信息和面试红线。渲染前引擎会整段排除该区域，既保证改哪个模块就带哪块的上下文，又绝不会把内部备注印进简历。
- **内容与视觉彻底解耦**：54 套风格、999 个原子 CSS 与 6 套布局模板（单栏、双栏、Hero 双栏、三栏、时间线、作品集）交由 AI 按岗位气质挑选组合，换风格不改正文。
- **本地隐私隔离**：姓名、电话、邮箱在 YAML 中仅保留 `${NAME}`、`${PHONE}`、`${EMAIL}` 占位符，导出时从本地环境变量注入，真实信息不进对话上下文、不进 Git 仓库。
- **多形态一次性导出**：单条命令输出 HTML、A4 PDF、高清长图与分页 PNG，支持 `watch` 监听自动重建。

## 环境要求

- **Node.js**：20.0 及以上
- **pnpm**：9.0 及以上
- **浏览器（用于导出 PDF 与图片）**：本机已安装 Chrome 或 Microsoft Edge（系统自动探测；也可按需安装 Playwright Chromium）

## 安装与快速开始

### 方式一：本地源码 + 任意 AI 客户端（推荐）

1. 克隆仓库并安装依赖、构建核心引擎：

```bash
git clone https://github.com/SanZiNEO/resume-builder.git
cd resume-builder
pnpm install
pnpm build
```

2. 校验并构建内置示例，确认环境正常：

```bash
node make.mjs validate --person demo-showcase
node make.mjs build --person demo-showcase
```

预期输出：

```text
全部通过
== 1/4 构建 HTML（demo-showcase）==
== 2/4 导出 PDF ==
== 3/4 截图（长图）==
== 4/4 分页 PNG ==
完成 → output/demo-showcase-<时间戳>
```

3. 打开你常用的 AI 客户端（Codex、Claude Code、Cursor 等），工作区指向本项目，发一句话即可开聊：

```text
加载这个项目和 AGENTS.md，帮我新建一个个人档案，我来聊经历你来改简历。
```

### 方式二：作为 DSH 桌面插件使用（可选）

如果你使用 DSH 客户端，可以直接安装本仓库内置的插件包 `dsh-resume-sp`（位于 `packages/dsh-plugin/`），获得开箱初始化工作区、侧栏实时预览与一键导出能力。

## 常用命令与配置

### CLI 命令速查

| 命令 | 说明 |
| :--- | :--- |
| `node make.mjs validate --person <name>` | 校验指定档案的所有 YAML 与样式引用 |
| `node make.mjs build --person <name>` | 生成 HTML、PDF、长图与分页 PNG 到 `output/` |
| `node make.mjs build --person <name> --no-pdf --no-images` | 仅生成 HTML（快速检查结构与样式） |
| `node make.mjs build --person <name> --layout two-column` | 临时指定布局渲染（不改 `theme.yaml`） |
| `node make.mjs watch --person <name>` | 监听 YAML 与样式变动，自动重建 HTML |
| `node make.mjs styles` | 生成 54 套完整样式手册 PDF、索引与画廊图 |

### 注入真实个人信息

在 `data/<name>/personal.yaml` 中保留 `${NAME}`、`${PHONE}`、`${EMAIL}` 占位符，导出时通过环境变量传入：

```powershell
# PowerShell
$env:NAME="张三"; $env:PHONE="138-0000-0000"; $env:EMAIL="zhangsan@example.com"
node make.mjs build --person me
```

```bash
# Bash / Zsh
NAME="张三" PHONE="138-0000-0000" EMAIL="zhangsan@example.com" \
  node make.mjs build --person me
```

## 项目结构

```text
resume-builder/
├── AGENTS.md              # AI 简历顾问协议与实操纪律
├── make.mjs               # CLI 入口（validate / build / watch / styles）
├── packages/
│   ├── core/              # 纯 TypeScript 渲染、校验、PDF 与图片导出引擎
│   └── dsh-plugin/        # DSH 客户端插件包（dsh-resume-sp）
├── styles/                # 54 套风格 / 999 个原子 CSS、suites.yaml 与索引
├── layouts/               # 6 套 HTML 布局模板
├── assets/                # 公共图标与静态素材
├── data/                  # 简历数据目录（内置 demo / demo-showcase 等示例）
├── scripts/               # 样式手册与画廊生成脚本（style-book.mjs）
└── docs/                  # 展示图与对话实录
```

<details>
<summary>展开查看：YAML 数据协议与行内语法速查</summary>

每个简历档案是一个独立目录 `data/<person>/`，按模块拆分为 `personal.yaml`、`summary.yaml`、`experience.yaml`、`education.yaml`、`skills.yaml`、`projects/*.yaml`、`theme.yaml` 等文件：

```yaml
section: 实习经历
items:
  - title: 云帆数科 · 运营实习生
    period: 2026.03 - 2026.06
    body:
      items:
        - 负责用户反馈台账（日均 **30–50 条**，累计 ~2,000 条），自建 Excel 分类透视表同步产研
        - 推进老用户回访（180 位 / 回收 **60+ 份**有效问卷），输出《高频卡点归类表》，2 条表单建议被采纳
      style: [sw-body, dot-list]
    style: [sw-card]

reference: |
  - 透视表“提效一半”为口头估算，红线：不写进简历正文
  - 客户标签批量导入页原型因排期延后未上线，面试被问时如实说明
```

- `**加粗**`：强调关键成果或数字
- `` `标签` ``：行内技术栈或关键词标签
- `[文字](URL)`：可点击外链
- `reference:`：顶层自由记忆区，渲染前整段丢弃，可写任意纯文本或 YAML 结构

</details>

## 常见问题

| 问题 | 原因 | 解决方法 |
| :--- | :--- | :--- |
| 导出 PDF / 图片提示找不到浏览器 | 本机未在默认路径找到 Chrome / Edge | 确认已安装 Chrome 或 Edge，或设置环境变量 `CHROME_PATH` 指向浏览器可执行文件 |
| 导出的简历里显示 `${NAME}` 字样 | 构建前未设置对应环境变量 | 在执行 `node make.mjs build` 前注入 `NAME`、`PHONE`、`EMAIL` 环境变量 |
| 内容略微多出几行变成两页 | 当前样式字号、间距或正文长度超出单页 A4 高度 | 让 AI 读取 `output/` 下最新生成的 HTML，检查生效 CSS 与板块高度后再微调，或叠加 `compact` 样式 |
| `node make.mjs` 提示核心未构建 | 刚克隆仓库尚未编译 `@resume/core` | 先在根目录运行 `pnpm install && pnpm build` |

## 贡献指南

欢迎提交 Issue 和 Pull Request：

1. Fork 本仓库并创建功能分支（`git checkout -b feat/your-idea`）
2. 新增样式或修改核心引擎后，运行 `pnpm build && pnpm test` 确保测试通过
3. 提交 Pull Request 并附上改动说明（涉及视觉样式请附单页渲染截图）

## License

[MIT](LICENSE)
