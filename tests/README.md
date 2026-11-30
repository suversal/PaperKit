# 轻章 PaperKit 自动化回归测试套件

支持直接通过 Node CLI 运行（零外部 npm 依赖）：

```bash
npm test
# 或直接执行：
node tests/image-import.js
```

也可通过本地静态服务在浏览器中打开 `tests/image-import.html` 查看可视化运行结果。

## 测试覆盖范围（共 5 组核心测试套件）

1. **Markdown Token-AST 编译器（`markdown.js`）**
   - 文稿头部元信息（标题、封面字段、Obsidian 双链图片 `[[...]]`）解析与正文首个一级标题自动去重；
   - Emoji 代理对（UTF-16 码元偏移）后的加粗、斜体、删除线、行内代码与超链接区间精确对齐；
   - 多级列表、任务复选框（`☑` / `☐`）、Obsidian 提示块（`> [!WARNING]`）、HTML `<img src="...">`、动态围栏代码块、独立推文链接转 `TWEET` 原生卡片；
   - `looksLikeMarkdown` 剪贴板智能识别准确率校验。
2. **外链下载重定向跟随与 SSRF 安全拦截（`background.js`）**
   - 验证公开图床 `301/302` 重定向正常拉取，并严格拦截指向 `127.0.0.1`、`192.168.x.x`、`169.254.169.254`、`[::1]` 等私有内网地址的请求。
3. **空白草稿零副作用初始化 + 并发预上传 + 全文单次注入（`fast-bridge.js` + `media.js`）**
   - 在空白 Draft.js 实例上零副作用提取合法 `CharacterMetadata` 原型；
   - 以 `examples/混排验收.md` 全量验证多图 4 路并发预上传（含瞬态 `502` 重试与 GIF 转码 `STATUS` 轮询）、21 个内容块单次入树与重挂载幂等防重传。
4. **非空草稿光标处追加插入（`mode: "insert"`）**
   - 验证在已有内容的草稿中粘贴 Markdown 片段时，精准插入在当前光标位置且不破坏既有段落。
5. **出网层代理块原地升级 `MEDIA` 与自动保存放行校验（`fast-bridge.js`）**
   - 验证 `DIVIDER` 代理原子块在 `ArticleEntityUpdateContent` 请求出网瞬间无损升级为 `Immutable` `MEDIA` 实体，确保 X 云端草稿持久化成功且不阻塞编辑器自动保存。
