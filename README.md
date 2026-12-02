<div align="center">
  <img src="./extension/icons/icon-128.png" alt="轻章 PaperKit Logo" width="92" height="92" />

  <h1>轻章 PaperKit</h1>

  <p>
    <strong>写完 Markdown，几秒排好一篇杂志级 X 深度长文（X Articles）</strong>
  </p>

  <p>
    一键原样导入正文与多张本地配图 · 自动生成含章节与字数概览的 <code>5:2</code> 专属封面 · 单浮窗实时目录大纲
  </p>

  <p>
    <a href="https://chromewebstore.google.com/detail/hjcilioalnnnfcfgpinlafklpdahknpj"><img src="https://img.shields.io/badge/Chrome_Web_Store-免费安装-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://paperkit.suversal.com"><img src="https://img.shields.io/badge/website-paperkit.suversal.com-0ea5e9?style=flat-square" alt="Official Website" /></a>
    <a href="https://github.com/suversal/PaperKit/releases"><img src="https://img.shields.io/badge/version-v1.0.1-1d9bf0?style=flat-square" alt="Version 1.0.1" /></a>
    <img src="https://img.shields.io/badge/privacy-100%25_Local_Zero_Server-10b981?style=flat-square" alt="100% Local" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-f59e0b?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="https://chromewebstore.google.com/detail/hjcilioalnnnfcfgpinlafklpdahknpj"><strong>🚀 Chrome 商店一键安装</strong></a> ·
    <a href="https://paperkit.suversal.com"><strong>🌐 产品官网</strong></a> ·
    <a href="#-三步使用教程">使用教程</a> ·
    <a href="#-核心亮点">核心功能</a> ·
    <a href="#-markdown-语法支持矩阵">语法矩阵</a> ·
    <a href="#-本地开发与测试">开发与测试</a> ·
    <a href="https://paperkit.suversal.com/privacy.html">隐私政策</a>
  </p>
</div>

---

## ✨ 为什么做「轻章 PaperKit」？

在 X（Twitter）撰写深度长文（`x.com/compose/articles`）是沉淀长期复利与高价值关注的最佳方式之一，但创作者从本地笔记工具（Obsidian、Notion、Typora 等）搬运文稿时，往往要经历半小时以上的机械重复劳动：

| 发布环节 | 传统手动搬运到 X 长文 | 使用 轻章 PaperKit |
| :--- | :--- | :--- |
| **正文排版与层级** | 逐段重调二级/三级标题、加粗引用与链接 | **单次编译原样还原**，自动剔除重复主标题 |
| **本地相对路径配图** | 去文件夹里翻找十几张图片逐张上传等待 | 关联一次笔记库，**4 路并发高速自动匹配直传** |
| **超 5MB 高清截图** | 上传报错中断，需手动打开压缩工具压图 | **浏览器本地自动无损瘦身**后直传云端 |
| **Markdown 数据表格** | 粘贴后退化成乱糟糟的竖线纯文本 | 直接转换为 **X 原生表格**（或超宽表转高清图） |
| **1500×600 (5:2) 头图** | 普通配图被上下裁切变形，需打开设计软件做图 | **1 秒自动绘制含章节脉络与总字数的 5:2 概览封面** |
| **长文结构巡检** | 几千字长文无目录，靠上下狂滚鼠标核对错漏 | 右上角 **单浮窗实时大纲**，平时可收起为 **44px 圆形悬浮球** |

---

## 🚀 核心亮点

### 1. 一键全格式导入 & 4 路并发极速传图
- **三种顺手导入方式**：支持直接在编辑器按 `⌘V / Ctrl+V` 粘贴 Markdown 源码、点击浮窗「导入」选择 `.md` 文件，或将 `.md` 文件连同图片文件夹直接拖入页面释放。
- **非空草稿智能追加**：在空白草稿导入会自动填入标题、正文与封面；在已有内容的草稿中粘贴 Markdown 片段，则会精准插入在当前光标位置而不覆盖原有内容。
- **多图并发直传与自动瘦身**：内置 4 路并发上传池（支持 PNG / JPEG / WebP / AVIF / SVG / 动态 GIF），遇到超过 X 限制的大体积静态图会在浏览器本地自动无损压缩，确保稳定写入云端草稿。

### 2. 自带「章节与字数概览」的 `5:2` 专属封面生成器
X 官方长文头图采用特殊的 `1500 × 600`（`5:2`）宽画幅比例。**轻章 PaperKit** 提供完整的头图解决方案：
- **智能提取或自动绘制**：优先读取文稿指定封面或正文首图；若文章无头图，可自动提取**文章标题 + 核心章节导览脉络 + 总字数与预计阅读时长**，即时渲染一张严丝合缝的杂志级 `5:2` 概览头图。
- **三套高辨识度配色主题**：内置 **「极夜黑金（Midnight）」**、**「深空蓝紫（Ocean）」** 与 **「极简白昼（Paper）」** 三种视觉风格，随时可一键重新生成或上传本地图片替换已有封面。

### 3. 单浮窗实时目录大纲（收放自如，零遮挡）
- **一体化极简交互**：大纲导航、导入入口、封面抽屉与偏好设置全部收纳在同一枚精致浮窗中，绝不弹出杂乱的多层二级弹窗。
- **长文体检一目了然**：实时计算中英文混排字数、预计阅读分钟数，以及章节、图片、表格、代码块数量；点击任意 `H2 / H3` 目录项即可平滑滚动定位，随页面阅读自动高亮当前小节。
- **44px 圆形悬浮球模式**：专注码字时点击右上角 `⌄`，面板即刻收拢为一颗小巧、可沿屏幕自由拖拽停靠的圆形品牌图标。

### 4. 本地笔记库持久关联 & 100% 本地隐私安全
- **Obsidian / 本地图片库免重复授权**：在浮窗 `⚙️ 设置` 中通过浏览器原生文件选择器关联一次本地笔记文件夹（只读句柄保存在本机 `IndexedDB`），后续粘贴含 `![](assets/pic.png)` 或 `![[pic.png]]` 的文稿均可自动匹配上传。
- **零外部服务器**：无账号体系、无云端中转、无任何第三方统计埋点，所有语法解析与画布渲染 100% 在浏览器本地完成。

---

## 📋 Markdown 语法支持矩阵

| 语法类别 | 支持详情 | 导入 X 长文后的表现 |
| :--- | :--- | :--- |
| **文章标题** | 文稿头部 `title` / `标题` 属性、首个 `# 一级标题` 或文件名 | 自动填入 X 标题栏，并自动去重正文中同名的首个 `# H1` |
| **章节小节** | `## H2`、`### H3`（`H4~H6` 自动平滑映射为 `H3`） | X 原生二级 / 三级章节标题，同步生成右侧可点击实时大纲 |
| **行内富文本** | `**加粗**`、`*斜体*`、`~~删除线~~`、`` `行内代码` ``、`[超链接](https://...)` | 完整保留嵌套与组合行内样式（精确处理 Emoji 双字节偏移） |
| **列表与任务** | 无序列表 `- / *`、有序列表 `1.`、嵌套列表、任务清单 `- [x]` / `- [ ]` | 原生有序/无序列表及 `☑ / ☐` 任务状态标识 |
| **引用与提示块** | 标准引用 `>` 及 Obsidian Callout（如 `> [!NOTE]`、`> [!TIP]`、`> [!WARNING]`） | 原生引用块并保留语义化图标前缀提示 |
| **数据表格** | 标准 GFM Markdown 表格（支持对齐与单元格内链接） | 默认转为 **X 原生可编辑表格**；亦可在设置中切换为高清自适应表格图 |
| **代码块与分隔线** | 围栏代码块 ```` ```lang ````（含三反引号嵌套保护）与 `---` 分隔线 | 原生代码块（保留缩进、空行与一键复制）及原生水平分割线 |
| **推文卡片嵌入** | 独立成行的 `https://x.com/.../status/...`（或 `twitter.com`）链接 | 自动解析推文 ID 并渲染为 **X 原生交互帖子卡片**（句内链接保持普通超链接） |
| **图片与动图** | 本地相对路径、Obsidian `![[图.png]]`、HTML `<img>`、公开 HTTP(S) 外链 | 支持 PNG / JPG / WebP / AVIF / SVG（本地转高清 PNG）/ 动态 GIF |

---

## 📦 安装方式

兼容 **Google Chrome**、**Microsoft Edge**、**Arc**、**Brave** 等 Chromium 内核桌面浏览器（建议版本 `>= 114`）。

### 方式一：Chrome 应用商店一键安装（最推荐 · 自动更新）
直接打开 [**Chrome 应用商店 — 轻章 PaperKit**](https://chromewebstore.google.com/detail/hjcilioalnnnfcfgpinlafklpdahknpj)，点击右上角 **「添加至 Chrome」** 即可一键完成安装，后续新版本会自动静默升级。

### 方式二：下载 Release 离线包安装（适合不便访问商店的环境）
1. 前往本仓库 [**Releases 页面**](https://github.com/suversal/PaperKit/releases) 下载最新版本的压缩包并解压到本地固定文件夹。
2. 在浏览器地址栏输入 `chrome://extensions` 并回车打开扩展管理页。
3. 开启页面右上角的 **「开发者模式」** 开关。
4. 点击左上角 **「加载已解压的扩展程序」**，选择解压后的文件夹（内含 `manifest.json` 的目录）即可完成安装。

### 方式三：克隆源码安装（适合开发者）
```bash
git clone https://github.com/suversal/PaperKit.git
```
然后在 `chrome://extensions` 开启「开发者模式」，点击「加载已解压的扩展程序」，选择仓库内的 **`extension`** 子目录即可。

---

## 📖 三步使用教程

### 第一步：打开 X 长文创作页（可选关联本地图片库）
访问 [`https://x.com/compose/articles`](https://x.com/compose/articles) 新建或打开一篇草稿，页面右上角会自动出现 **轻章 PaperKit** 浮窗。
> **💡 小贴士（Obsidian / 本地写作者）**：点击浮窗右上角 `⚙️ 设置` → **「关联图片目录」**，选择你的笔记仓库根目录并授权读取。设置一次后浏览器会自动记住，以后直接复制粘贴 Markdown 文字就能自动抓到对应的本地配图。

### 第二步：粘贴、点选或拖入文稿
任选最顺手的一种方式导入：
- **快捷键粘贴**：直接在正文编辑区按 `⌘V`（macOS）或 `Ctrl+V`（Windows）；
- **按钮选择**：点击浮窗顶部的蓝色 **「导入」** 按钮选择 `.md` 文件；
- **拖拽释放**：把 `.md` 文件（或包含图片素材的整个文件夹）直接拖进浏览器窗口松手。

> **关于多图文章刷新加载**：为确保十几张高清大图高速并发写入云端草稿且不卡死编辑器，含图文章保存完成后浮窗会温和提示是否刷新页面以加载全部高清原图；你也可以在 `⚙️ 设置` 中勾选 **「导入含图文章后自动刷新加载图片」** 实现全自动加载。

### 第三步：设置 `5:2` 概览封面 & 大纲核对发布
- 点击浮窗顶部的 **封面图标**（或大纲首行的「文章封面」）：可自由切换 **极夜黑金 / 深空蓝紫 / 极简白昼** 配色，点击 **「立即生成封面」** 一键绘制带章节概览的 `5:2` 头图，或点击 **「上传本地图片」** 替换自定义头图。
- 点击浮窗中的各级章节标题，快速跳转巡检全文排版与图表位置，确认无误后点击 X 右上角官方「发布」按钮即可。

---

## 🗂️ 项目目录结构

```text
PaperKit/
├── extension/                  # Chrome 扩展核心源码（Manifest V3，零构建直载）
│   ├── manifest.json           # 扩展清单与最小权限声明
│   ├── background.js           # Service Worker：公开外链拉取、重定向跟随与内网 SSRF 防护
│   ├── fast-bridge.js          # MAIN World 桥接层：Draft.js 单次编译注入、4 路并发传图与云端落库确认
│   ├── markdown.js             # Token-AST 编译器：Markdown / Obsidian 语法到结构化内容块无损映射
│   ├── media.js                # 媒体与画布引擎：本地目录 IndexedDB 持久化、大图压缩、5:2 概览封面绘制
│   ├── editor.js               # 编辑器协同层：路由感知、封面设置/替换控制、实时大纲采集与滚动定位
│   ├── content.js              # 单体浮窗与 44px 圆形悬浮球 UI 状态机
│   ├── content.css             # 浮窗与悬浮球独立作用域样式
│   ├── icons/                  # 多尺寸高清扩展图标（16 / 32 / 48 / 128）
│   └── vendor/                 # 本地打包的开源解析依赖（marked、js-yaml）
├── site/                       # Apple 滚动叙事风产品宣传官网源码（纯静态零依赖）
│   ├── index.html              # 官网主页（含首屏驻留缩屏、前后滑动对比、3D 封面预览与三步联动）
│   ├── privacy.html            # 双语隐私政策网页（可直接用于商店上架审核）
│   ├── styles.css              # 响应式黑白灰高反差视觉样式
│   └── main.js                 # 60fps 滚动驱动与微交互脚本
├── examples/                   # 多场景验收样稿（图片、表格、推文卡片、全要素混排样稿）
├── tests/                      # Node / 浏览器双端自动化回归测试套件
│   └── image-import.js         # 覆盖 AST 编译、SSRF 防护、并发传图与出网落库的 5 组测试
├── scripts/
│   └── pack-cws.sh             # 一键生成 Chrome Web Store / Release 上传压缩包脚本
├── PRIVACY.md                  # 仓库版中英双语隐私政策文档
└── LICENSE                     # MIT 开源许可证
```

---

## 🛠️ 本地开发与测试

本项目采用零打包构建（Zero-Build）纯原生架构，修改 `extension/` 后在 `chrome://extensions` 点击刷新即可即时生效。

```bash
# 1. 运行全量自动化回归测试套件（需 Node.js >= 18）
npm test

# 2. 本地启动产品宣传官网预览（访问 http://127.0.0.1:8080）
npm run site

# 3. 打包生成干净的商店发布压缩包（输出至 dist/PaperKit-1.0.0-cws-upload.zip）
npm run pack
```

---

## 🔒 隐私与安全承诺

- **100% 客户端本地处理**：所有文稿解析、本地目录读取、图片压缩与封面渲染均在你的浏览器内存中完成，不经过任何外部服务器。
- **内网安全防护**：后台在拉取 Markdown 中的公开外链图片时，强制采用无凭据模式（`credentials: "omit"`）并内置私有内网 IP / `localhost` 拦截校验。
- 详情请查阅 [PRIVACY.md](./PRIVACY.md)。

---

## 🙏 致谢与开源许可

- Markdown 词法解析基于 [marked](https://github.com/markedjs/marked)（MIT License）
- 文稿元信息解析基于 [js-yaml](https://github.com/nodeca/js-yaml)（MIT License）

本项目基于 [MIT License](./LICENSE) 开源发布。欢迎提交 Issue 反馈建议或发起 Pull Request 共建！

> **免责声明**：轻章 PaperKit 是独立开发的第三方创作者效率扩展，与 X Corp. 没有任何隶属或官方背书关系。
