# 隐私政策 / Privacy Policy — 轻章 PaperKit

**最后更新日期 / Last Updated:** 2026-11-30  
**适用产品 / Product:** 轻章 PaperKit — X 长文排版、封面生成与大纲（Chrome / Chromium 浏览器扩展）

---

## 中文版（Chinese）

### 1. 核心承诺：纯本地运行，零数据收集
**轻章 PaperKit** 是一款运行在浏览器本地的 X Articles（`https://x.com/compose/articles`）排版与导入辅助工具。**我们不拥有、不运营任何后端采集服务器，不收集、不存储、不传输、也不出售您的任何个人身份信息、账号凭据、浏览记录或文稿内容。**

### 2. 本地存储的数据说明
为了记住您的排版习惯，扩展仅在您的浏览器本地存储以下配置数据（数据永远不会离开您的设备）：
- **`chrome.storage.local` / `localStorage`**：保存表格导入模式、5:2 封面默认配色、是否自动确认裁切弹窗及右上角浮窗拖拽坐标。
- **本地 `IndexedDB`（`xmd-vault-store`）**：仅当您主动点击「关联本地图片目录」并通过浏览器原生选择器授权后，在本地保存只读文件夹句柄（`FileSystemDirectoryHandle`），以便粘贴 Markdown 时匹配本地相对路径图片。您可随时在设置中一键解除关联。

### 3. 网络请求与权限用途说明
本扩展声明的权限严格服务于您主动触发的「将 Markdown 导入 X Articles 草稿」单一用途：
1. **`storage` 权限**：在浏览器本地持久化您的导入偏好设置。
2. **`https://x.com/*` 内容脚本（Content Scripts）**：仅在 X 站内挂载大纲与导入浮窗，并在您编辑 X Articles 草稿时将编译后的排版内容与配图写入您自己的 X 草稿箱（`upload.x.com` / `x.com`）。
3. **`https://*/*` 与 `http://*/*` 主机权限（Host Permissions）**：仅当您导入的 Markdown 文稿中包含外部公开图床链接（如 `![图片](https://...)`）时，由扩展后台按无凭据模式（`credentials: "omit"`、`no-referrer`，并内置私有内网 IP 与 `localhost` SSRF 拦截）拉取该图片字节流，以便上传至您的 X 文章草稿中。扩展绝不会读取其他第三方网站的页面 DOM、Cookie 或浏览历史。

### 4. 第三方共享与合规声明
- 我们**不会**将用户数据出售给任何第三方。
- 我们**不会**将用户数据用于与扩展单一核心功能无关的广告投放、用户画像或信用评估。
- 扩展内所有第三方开源库（`marked`、`js-yaml`）均完整打包在本地扩展包内，无任何远程代码加载或第三方统计 SDK。

### 5. 联系方式
如对本隐私政策有任何疑问，请通过官网或 GitHub Issues 与我们联系：  
- 产品官网：<https://paperkit.suversal.com>  
- 在线隐私政策：<https://paperkit.suversal.com/privacy.html>  
- 项目主页：<https://github.com/suversal/PaperKit>  
- 问题反馈：<https://github.com/suversal/PaperKit/issues>

---

## English Version

### 1. Overview: 100% Local Processing & Zero Data Collection
**PaperKit (轻章 PaperKit)** is a client-side authoring and Markdown import extension built exclusively for X Articles (`https://x.com/compose/articles`). **We do not operate any external backend servers, and we do not collect, log, store, transmit, or sell any personal data, account credentials, browsing history, or article drafts.**

### 2. Local Storage Only
All user preferences stay strictly inside your local browser environment:
- **`chrome.storage.local` & `localStorage`**: Stores UI preferences such as table conversion mode, 5:2 cover theme selection, auto-crop toggle, and floating dock position.
- **`IndexedDB` (`xmd-vault-store`)**: When you explicitly select a local asset folder via the browser's native File System Access picker, a read-only `FileSystemDirectoryHandle` is stored locally so relative Markdown images can be matched automatically. You can revoke or clear this binding at any time.

### 3. Permissions & Network Activity
Every permission requested in `manifest.json` serves the single purpose of importing and formatting Markdown drafts in X Articles:
1. **`storage`**: Saves local formatting and cover preferences on your device.
2. **`content_scripts` on `https://x.com/*`**: Renders the floating outline/import dock on X Articles pages and writes your compiled Markdown blocks and media into your own X Article draft (`x.com` / `upload.x.com`).
3. **`host_permissions` (`https://*/*`, `http://*/*`)**: Used exclusively by the background service worker when a Markdown document you import references external public HTTP(S) image URLs (`![alt](https://...)`), allowing cross-origin fetching of those images (`credentials: "omit"`, `referrerPolicy: "no-referrer"`, with built-in private-IP/localhost SSRF blocking) so they can be uploaded into your X Article draft. PaperKit never inspects DOM content, cookies, or browsing activity on third-party websites.

### 4. Data Sharing & Limited Use Disclosure
- We **never** sell or transfer user data to third parties.
- We **never** use data for personalized advertising, analytics, profiling, or creditworthiness lending purposes.
- All parsing libraries (`marked`, `js-yaml`) are bundled locally inside the extension package with zero remote code execution.

### 5. Contact
If you have questions regarding this Privacy Policy, please reach out via our official website or GitHub:  
- Official Website: <https://paperkit.suversal.com>  
- Online Privacy Policy: <https://paperkit.suversal.com/privacy.html>  
- Repository: <https://github.com/suversal/PaperKit>
