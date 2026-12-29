(() => {
  "use strict";

  const api = globalThis.xMd;
  const i18n = globalThis.xMdI18n;
  const t = (key, vars) => (i18n ? i18n.t(key, vars) : key);
  const MAX_MD_BYTES = 2 * 1024 * 1024;
  const MAX_TOTAL_MEDIA_BYTES = 180 * 1024 * 1024;
  const DOCK_POS_KEY = "xmd:dock-pos";

  const ICON_BRAND =
    '<svg class="xmd-brand-mark" aria-hidden="true" width="21" height="21" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="8.5" fill="url(#pkBg)"/><rect x="6.5" y="5.2" width="19" height="21.6" rx="3.4" fill="#FFFFFF"/><rect x="8.6" y="7.2" width="14.8" height="6.8" rx="1.8" fill="url(#pkCover)"/><path d="M20.4 9.1L21 10.4L22.3 11L21 11.6L20.4 12.9L19.8 11.6L18.5 11L19.8 10.4L20.4 9.1Z" fill="#FFFFFF"/><circle cx="9.8" cy="17.2" r="1.2" fill="#1D9BF0"/><rect x="12.2" y="16.1" width="11.2" height="2.2" rx="1.1" fill="#0F172A"/><rect x="8.6" y="19.9" width="12.6" height="1.9" rx="0.95" fill="#475569"/><rect x="10.8" y="23.2" width="8.6" height="1.8" rx="0.9" fill="#94A3B8"/><defs><linearGradient id="pkBg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse"><stop stop-color="#38BDF8"/><stop offset="0.52" stop-color="#1D9BF0"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient><linearGradient id="pkCover" x1="8.6" y1="7.2" x2="23.4" y2="14" gradientUnits="userSpaceOnUse"><stop stop-color="#FBBF24"/><stop offset="1" stop-color="#F97316"/></linearGradient></defs></svg>';
  const ICON_ORB =
    '<svg class="xmd-orb-svg" aria-hidden="true" width="38" height="38" viewBox="0 0 40 40" fill="none"><circle cx="20" cy="20" r="19" fill="url(#pkOrbBg)"/><circle cx="20" cy="20" r="18.3" stroke="rgba(255,255,255,0.28)" stroke-width="1.2"/><rect x="10.4" y="8.4" width="19.2" height="23.2" rx="3.8" fill="#FFFFFF"/><rect x="12.6" y="10.6" width="14.8" height="7.2" rx="2" fill="url(#pkOrbCover)"/><path d="M24.4 12.4L25.05 13.85L26.5 14.5L25.05 15.15L24.4 16.6L23.75 15.15L22.3 14.5L23.75 13.85L24.4 12.4Z" fill="#FFFFFF"/><circle cx="13.9" cy="21.1" r="1.25" fill="#1D9BF0"/><rect x="16.4" y="19.95" width="10.8" height="2.3" rx="1.15" fill="#0F172A"/><rect x="12.6" y="24.0" width="12.6" height="2.0" rx="1" fill="#475569"/><rect x="14.8" y="27.4" width="8.6" height="1.8" rx="0.9" fill="#94A3B8"/><defs><linearGradient id="pkOrbBg" x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse"><stop stop-color="#38BDF8"/><stop offset="0.52" stop-color="#1D9BF0"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient><linearGradient id="pkOrbCover" x1="12.6" y1="10.6" x2="27.4" y2="17.8" gradientUnits="userSpaceOnUse"><stop stop-color="#FBBF24"/><stop offset="1" stop-color="#F97316"/></linearGradient></defs></svg>';
  const ICON_DOC =
    '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M12 18v-6"/><path d="m9.5 15.5 2.5 2.5 2.5-2.5"/></svg>';
  const ICON_FOLDER =
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
  const ICON_IMAGE =
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>';
  const ICON_SPARK =
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z"/></svg>';
  const ICON_GEAR =
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
  const ICON_CHEVRON =
    '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

  let settings = {
    language: "auto",
    tableMode: "native",
    coverMode: "smart",
    coverTheme: "midnight",
    autoFormatPaste: true,
    autoCropCover: true,
    inlineCodeBold: true,
    autoReloadImages: false,
    outlineCollapsed: false,
    coverPolicyV2: true
  };

  // Active inline view inside the single unified dock: "outline" | "cover" | "settings"
  let activeTab = "outline";
  let busy = false;
  let activeController = null;
  let pendingTask = null;
  let pendingHydrationReload = null; // { sec, summaryDesc, imagesCount } when waiting for user to refresh
  let statusAutoClearTimer = 0;
  let dragDepth = 0;

  // --- Single Unified Floating Dock + Drag Overlay ---

  const dropOverlay = document.createElement("div");
  dropOverlay.id = "x-md-drop-overlay";
  dropOverlay.hidden = true;
  dropOverlay.innerHTML = `
    <div class="xmd-drop-box">
      ${ICON_DOC}
      <strong data-i18n="drop.title">松开即可导入 Markdown</strong>
      <span data-i18n="drop.desc">支持拖入 .md 文件、同时拖入图片，或直接拖入整个文件夹</span>
    </div>
  `;

  const dock = document.createElement("aside");
  dock.id = "x-md-dock";
  dock.hidden = true;
  dock.innerHTML = `
    <button type="button" class="xmd-orb-trigger" id="xmd-orb-trigger" data-action="expand-orb" data-i18n-title="dock.orbTitle" title="展开轻章 PaperKit（按住可拖动位置）">
      ${ICON_ORB}
      <i class="xmd-orb-badge" id="xmd-orb-badge" hidden></i>
    </button>

    <header class="xmd-dock-head" id="xmd-dock-drag" data-i18n-title="dock.dragTitle" title="按住空白处可拖动位置">
      <div class="xmd-dock-title-group">
        ${ICON_BRAND}
        <strong class="xmd-dock-title" id="xmd-dock-title">大纲</strong>
        <span class="xmd-dock-stats" id="xmd-dock-stats">0 字</span>
      </div>
      <div class="xmd-dock-toolbar">
        <button type="button" class="xmd-import-pill" data-action="pick-md" data-i18n-title="dock.importTitle" title="选择本地 .md 文件直接导入（支持 Cmd+V 粘贴或拖拽）">
          ${ICON_DOC}
          <span id="xmd-import-pill-text" data-i18n="dock.import">导入</span>
        </button>
        <button type="button" class="xmd-tool-btn xmd-edit-only-tool" data-action="tab-cover" id="xmd-btn-cover" data-i18n-title="dock.coverTitle" title="封面设置与生成">
          ${ICON_IMAGE}
          <i class="xmd-dot" id="xmd-cover-dot" hidden></i>
        </button>
        <button type="button" class="xmd-tool-btn xmd-settings-tool" data-action="tab-settings" id="xmd-btn-settings" data-i18n-title="dock.settingsTitle" title="偏好设置">
          ${ICON_GEAR}
        </button>
        <button type="button" class="xmd-tool-btn xmd-fold-btn" data-action="toggle-collapse" id="xmd-btn-fold" data-i18n-title="dock.foldTitle" title="收起为悬浮图标">
          ${ICON_CHEVRON}
        </button>
      </div>
    </header>

    <div id="xmd-status-banner" class="xmd-status-banner" hidden>
      <div class="xmd-status-top">
        <strong id="xmd-status-title" data-i18n="status.ready">准备就绪</strong>
        <div class="xmd-status-right">
          <span id="xmd-status-meta"></span>
          <button type="button" class="xmd-status-dismiss" id="xmd-status-close" data-action="dismiss-status" data-i18n-aria="dock.closeStatus" aria-label="关闭提示" hidden>✕</button>
        </div>
      </div>
      <p id="xmd-status-desc" hidden></p>
      <div id="xmd-progress-wrap" class="xmd-progress-wrap" hidden>
        <div class="xmd-progress-bar"><div id="xmd-progress-fill"></div></div>
      </div>
      <ul id="xmd-missing-list" class="xmd-missing-list" hidden></ul>
      <div id="xmd-prompt-actions" class="xmd-row" hidden></div>
    </div>

    <div class="xmd-dock-body" id="xmd-dock-body">
      <!-- View 1: Live Outline & Empty-Draft Dropzone -->
      <section class="xmd-view" id="xmd-view-outline">
        <div id="xmd-empty-dropzone" class="xmd-empty-dropzone" hidden>
          <button type="button" class="xmd-dropzone-card" data-action="pick-md">
            <span class="xmd-dropzone-icon">${ICON_DOC}</span>
            <strong data-i18n="empty.pickMd">选择 Markdown 文件导入</strong>
            <small data-i18n="empty.pickMdHint">支持直接 Cmd+V 粘贴，或拖入 .md 与素材文件夹</small>
          </button>
          <div class="xmd-quick-pills">
            <button type="button" class="xmd-chip-btn" data-action="tab-settings" id="xmd-quick-vault">
              ${ICON_FOLDER}
              <span id="xmd-quick-vault-text">关联图片目录</span>
            </button>
            <button type="button" class="xmd-chip-btn" data-action="tab-cover" id="xmd-quick-cover">
              ${ICON_IMAGE}
              <span id="xmd-quick-cover-text">智能封面</span>
            </button>
          </div>
        </div>

        <div id="xmd-refresh-bar" class="xmd-refresh-bar" hidden>
          <span id="xmd-refresh-bar-text" data-i18n="refresh.barText">图片已保存，刷新后即可显示</span>
          <button type="button" class="xmd-btn-primary" data-action="manual-reload" data-i18n="refresh.now">立即刷新</button>
        </div>
        <ul class="xmd-outline-list" id="xmd-outline-list" hidden></ul>
        <footer class="xmd-outline-foot" id="xmd-outline-foot" hidden></footer>
      </section>

      <!-- View 2: Inline Cover Drawer (Settings above -> Action buttons at bottom!) -->
      <section class="xmd-view xmd-drawer" id="xmd-view-cover" hidden>
        <div class="xmd-drawer-head">
          <div class="xmd-drawer-title">
            <strong data-i18n="cover.drawerTitle">文章封面</strong>
            <span class="xmd-badge" id="xmd-cover-badge">未设置</span>
          </div>
          <button type="button" class="xmd-back-link" data-action="tab-outline" data-i18n="common.back">返回</button>
        </div>

        <label class="xmd-field-group">
          <span class="xmd-field-label" data-i18n="cover.autoLabel">导入时自动设置封面</span>
          <select id="xmd-opt-cover">
            <option value="smart" data-i18n="cover.mode.smart">智能封面（有图取首图，无图自动生成概览封面）</option>
            <option value="auto-card" data-i18n="cover.mode.autoCard">始终自动生成含文章概览的 5:2 封面</option>
            <option value="frontmatter" data-i18n="cover.mode.frontmatter">仅使用文档开头指定的 cover 属性</option>
            <option value="none" data-i18n="cover.mode.none">不自动设置封面</option>
          </select>
        </label>

        <div class="xmd-field-group">
          <span class="xmd-field-label" data-i18n="cover.themeLabel">标题封面配色风格</span>
          <div class="xmd-theme-pills" id="xmd-theme-pills">
            <button type="button" class="xmd-theme-pill" data-theme-val="midnight" data-i18n="cover.theme.midnight">极夜黑金</button>
            <button type="button" class="xmd-theme-pill" data-theme-val="ocean" data-i18n="cover.theme.ocean">深空蓝紫</button>
            <button type="button" class="xmd-theme-pill" data-theme-val="paper" data-i18n="cover.theme.paper">极简白昼</button>
          </div>
        </div>

        <div class="xmd-cover-footer">
          <span class="xmd-field-label" data-i18n="cover.applyNow">立即设置当前草稿封面</span>
          <div class="xmd-cover-grid">
            <button type="button" class="xmd-action-btn-secondary" data-action="upload-cover">
              ${ICON_IMAGE}
              <span data-i18n="cover.uploadLocal">上传本地图片</span>
            </button>
            <button type="button" class="xmd-action-btn-primary" data-action="generate-cover">
              ${ICON_SPARK}
              <span data-i18n="cover.generateNow">立即生成封面</span>
            </button>
          </div>
        </div>
      </section>

      <!-- View 3: Inline Vault & Preferences Drawer (same card, zero popup!) -->
      <section class="xmd-view xmd-drawer" id="xmd-view-settings" hidden>
        <div class="xmd-drawer-head">
          <strong data-i18n="settings.title">偏好设置</strong>
          <button type="button" class="xmd-back-link" id="xmd-settings-back" data-action="tab-outline" data-i18n="common.back">返回</button>
        </div>

        <label class="xmd-field-group">
          <span class="xmd-field-label" data-i18n="settings.languageLabel">界面语言</span>
          <select id="xmd-opt-language">
            <option value="auto" data-i18n="settings.lang.auto">跟随浏览器 (Auto)</option>
            <option value="zh-CN" data-i18n="settings.lang.zh">简体中文</option>
            <option value="en" data-i18n="settings.lang.en">English</option>
          </select>
        </label>

        <div class="xmd-vault-box">
          <div class="xmd-vault-info">
            ${ICON_FOLDER}
            <div class="xmd-vault-texts">
              <strong id="xmd-vault-label">本地图片目录：未关联</strong>
              <small id="xmd-vault-hint">关联本地素材或 Obsidian 库目录，粘贴时自动匹配图片</small>
            </div>
          </div>
          <div class="xmd-vault-btns">
            <button type="button" class="xmd-mini-btn" data-action="bind-vault" id="xmd-vault-bind">选择</button>
            <button type="button" class="xmd-mini-btn" data-action="clear-vault" id="xmd-vault-clear" hidden>解除</button>
          </div>
        </div>

        <label class="xmd-field-group">
          <span class="xmd-field-label" data-i18n="settings.tableLabel">表格转换方式</span>
          <select id="xmd-opt-table">
            <option value="native" data-i18n="settings.table.native">原生表格（推荐）</option>
            <option value="image" data-i18n="settings.table.image">转为高清图片</option>
          </select>
        </label>

        <div class="xmd-checks-group">
          <label class="xmd-check-row">
            <input type="checkbox" id="xmd-opt-auto-format-paste" checked>
            <span data-i18n="settings.autoFormatPaste">粘贴剪贴板内容时自动格式化 Markdown</span>
          </label>
          <label class="xmd-check-row">
            <input type="checkbox" id="xmd-opt-autoreload">
            <span data-i18n="settings.autoReload">导入含图文章后自动刷新加载图片</span>
          </label>
          <label class="xmd-check-row">
            <input type="checkbox" id="xmd-opt-autocrop" checked>
            <span data-i18n="settings.autoCrop">上传封面时自动确认默认裁切</span>
          </label>
          <label class="xmd-check-row">
            <input type="checkbox" id="xmd-opt-inline-code-bold" checked>
            <span data-i18n="settings.inlineCodeBold">行内代码去反引号并加粗显示</span>
          </label>
        </div>

        <div class="xmd-drawer-foot">
          <span class="xmd-ver" id="xmd-ver-text">轻章 PaperKit v1.0.0</span>
          <button type="button" class="xmd-text-btn" data-action="probe" data-i18n="settings.probe">导出诊断日志</button>
        </div>
      </section>
    </div>
  `;

  const mdPicker = document.createElement("input");
  mdPicker.type = "file";
  mdPicker.accept = ".md,.markdown,.txt";
  mdPicker.hidden = true;

  const fallbackDirPicker = document.createElement("input");
  fallbackDirPicker.type = "file";
  fallbackDirPicker.setAttribute("webkitdirectory", "");
  fallbackDirPicker.hidden = true;

  const singleImagePicker = document.createElement("input");
  singleImagePicker.type = "file";
  singleImagePicker.accept = "image/*,.svg,.avif";
  singleImagePicker.hidden = true;
  let pendingSingleHref = "";

  const coverFilePicker = document.createElement("input");
  coverFilePicker.type = "file";
  coverFilePicker.accept = "image/*,.svg,.avif";
  coverFilePicker.hidden = true;

  const el = (id) => dock.querySelector(`#${id}`);

  // --- Theme, Tab & Vault Sync ---

  function detectTheme() {
    const bg = getComputedStyle(document.body).backgroundColor;
    const nums = bg.match(/[\d.]+/gu)?.map(Number);
    const isDark =
      nums && nums.length >= 3 && nums[3] !== 0
        ? 0.2126 * nums[0] + 0.7152 * nums[1] + 0.0722 * nums[2] < 128
        : matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = isDark ? "dark" : "light";
    dock.dataset.theme = theme;
    dropOverlay.dataset.theme = theme;
  }

  function coverModeShortLabel() {
    const cm = settings.coverMode === "first-image" ? "smart" : settings.coverMode || "smart";
    if (cm === "smart") return t("cover.short.smart");
    if (cm === "auto-card") return t("cover.short.autoCard");
    if (cm === "frontmatter") return t("cover.short.frontmatter");
    return t("cover.short.none");
  }

  function applyTranslations() {
    if (i18n) i18n.setLanguage(settings.language || "auto");
    for (const root of [dropOverlay, dock]) {
      root.querySelectorAll("[data-i18n]").forEach((node) => {
        node.textContent = t(node.dataset.i18n);
      });
      root.querySelectorAll("[data-i18n-title]").forEach((node) => {
        node.title = t(node.dataset.i18nTitle);
      });
      root.querySelectorAll("[data-i18n-aria]").forEach((node) => {
        node.setAttribute("aria-label", t(node.dataset.i18nAria));
      });
    }
    const ver = globalThis.chrome?.runtime?.getManifest?.().version || "1.0.1";
    const verEl = el("xmd-ver-text");
    if (verEl) verEl.textContent = `${t("brand.name")} v${ver}`;
    if (!api.EDIT_PATH.test(api.route())) {
      el("xmd-dock-title").textContent = t("brand.name");
    } else {
      el("xmd-dock-title").textContent = t("dock.outlineTitle");
    }
    el("xmd-quick-cover-text").textContent = coverModeShortLabel();
    if (pendingHydrationReload) revealPersistentRefreshBar();
  }

  async function refreshVaultUi() {
    const status = await api.getVaultStatus();
    const label = el("xmd-vault-label");
    const hint = el("xmd-vault-hint");
    const bindBtn = el("xmd-vault-bind");
    const clearBtn = el("xmd-vault-clear");
    const quickText = el("xmd-quick-vault-text");
    const quickChip = el("xmd-quick-vault");

    if (!status.bound) {
      label.textContent = t("settings.vault.unbound");
      hint.textContent = t("settings.vault.unboundHint");
      bindBtn.textContent = t("settings.vault.chooseDir");
      clearBtn.hidden = true;
      quickText.textContent = t("empty.bindVault");
      quickChip.dataset.active = "false";
    } else if (status.granted) {
      label.textContent = t("settings.vault.bound", { name: status.name });
      hint.textContent = t("settings.vault.boundHint");
      bindBtn.textContent = t("settings.vault.change");
      clearBtn.textContent = t("settings.vault.clear");
      clearBtn.hidden = false;
      quickText.textContent = t("settings.vault.quickBound", { name: status.name });
      quickChip.dataset.active = "true";
    } else {
      label.textContent = t("settings.vault.remembered", { name: status.name });
      hint.textContent = t("settings.vault.rememberedHint");
      bindBtn.textContent = t("settings.vault.authorize");
      clearBtn.textContent = t("settings.vault.clear");
      clearBtn.hidden = false;
      quickText.textContent = t("settings.vault.quickPending", { name: status.name });
      quickChip.dataset.active = "warn";
    }

    el("xmd-quick-cover-text").textContent = coverModeShortLabel();
  }

  let preferredOrbRight = null;

  function syncDockShape() {
    const isCollapsed = dock.dataset.collapsed === "true";
    const bannerHidden = el("xmd-status-banner").hidden;
    const isOrb = isCollapsed && bannerHidden;
    dock.dataset.orb = isOrb ? "true" : "false";
    dock.dataset.route = api.EDIT_PATH.test(api.route()) ? "edit" : "list";

    const orbBadge = el("xmd-orb-badge");
    if (orbBadge) orbBadge.hidden = !pendingHydrationReload;

    // If the user parked the 44px orb near the far-left edge, gently clamp `right`
    // while expanded so the 312px card never overflows off the left side of the screen!
    if (!isOrb && dock.style.right) {
      const curRight = parseFloat(dock.style.right);
      const maxCardRight = Math.max(12, window.innerWidth - 324);
      if (Number.isFinite(curRight) && curRight > maxCardRight) {
        if (preferredOrbRight === null) preferredOrbRight = curRight;
        dock.style.right = `${maxCardRight}px`;
      }
    } else if (isOrb && preferredOrbRight !== null) {
      dock.style.right = `${Math.max(12, Math.min(window.innerWidth - 58, preferredOrbRight))}px`;
      preferredOrbRight = null;
    }
  }

  function setTab(nextTab) {
    const onEdit = api.EDIT_PATH.test(api.route());
    activeTab = nextTab;
    if (onEdit && settings.outlineCollapsed) {
      settings.outlineCollapsed = false;
    }
    dock.dataset.collapsed = "false";

    el("xmd-view-outline").hidden = activeTab !== "outline";
    el("xmd-view-cover").hidden = !onEdit || activeTab !== "cover";
    el("xmd-view-settings").hidden = activeTab !== "settings";

    if (!onEdit && activeTab === "outline") {
      // On draft list page, expanded outline view shows the welcoming quick-import dropzone
      el("xmd-empty-dropzone").hidden = false;
      el("xmd-quick-cover").hidden = true;
      el("xmd-outline-list").hidden = true;
      el("xmd-outline-foot").hidden = true;
    } else if (onEdit) {
      el("xmd-quick-cover").hidden = false;
    }

    el("xmd-btn-cover").dataset.selected = activeTab === "cover" ? "true" : "false";
    el("xmd-btn-settings").dataset.selected = activeTab === "settings" ? "true" : "false";
    syncDockShape();

    if (activeTab === "settings") void refreshVaultUi();
    if (activeTab === "outline" && onEdit) scheduleOutlineRefresh(20);
  }

  // --- Inline Status Banner (Zero Separate Popup) ---

  function clearStatusTimer() {
    if (statusAutoClearTimer) {
      clearTimeout(statusAutoClearTimer);
      statusAutoClearTimer = 0;
    }
  }

  function hideStatusBanner() {
    clearStatusTimer();
    el("xmd-status-banner").hidden = true;
    syncDockShape();
  }

  function scheduleStatusAutoClear(ms = 4500) {
    clearStatusTimer();
    statusAutoClearTimer = setTimeout(() => {
      if (!busy && !pendingTask) {
        hideStatusBanner();
      }
    }, ms);
  }

  function showStatus({ tone = "info", title, meta = "", desc = "", percent = null, missing = [], actions = [], dismissible = true }) {
    clearStatusTimer();
    detectTheme();
    dock.hidden = false;

    const banner = el("xmd-status-banner");
    banner.hidden = false;
    syncDockShape();
    banner.dataset.tone = tone;
    el("xmd-status-title").textContent = title || "";
    el("xmd-status-meta").textContent = meta || "";
    el("xmd-status-close").hidden = !dismissible || busy;

    const descEl = el("xmd-status-desc");
    descEl.textContent = desc || "";
    descEl.hidden = !desc;

    const progWrap = el("xmd-progress-wrap");
    const progFill = el("xmd-progress-fill");
    if (typeof percent === "number") {
      progWrap.hidden = false;
      progFill.style.width = `${Math.max(4, Math.min(100, percent))}%`;
    } else {
      progWrap.hidden = true;
    }

    const listEl = el("xmd-missing-list");
    listEl.replaceChildren();
    if (missing.length) {
      listEl.hidden = false;
      for (const item of missing.slice(0, 5)) {
        const li = document.createElement("li");
        const span = document.createElement("span");
        span.textContent = item.text;
        li.append(span);
        if (item.href && !busy) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "xmd-mini-btn";
          btn.dataset.action = "replace-single";
          btn.dataset.href = item.href;
          btn.textContent = t("status.replaceSingle");
          li.append(btn);
        }
        listEl.append(li);
      }
      if (missing.length > 5) {
        const more = document.createElement("li");
        more.textContent = t("status.moreMissing", { count: missing.length - 5 });
        listEl.append(more);
      }
    } else {
      listEl.hidden = true;
    }

    const actionsEl = el("xmd-prompt-actions");
    actionsEl.replaceChildren();
    if (actions.length) {
      actionsEl.hidden = false;
      for (const act of actions) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = act.primary ? "xmd-btn-primary" : "xmd-btn-secondary";
        btn.textContent = act.label;
        btn.addEventListener("click", act.onClick);
        actionsEl.append(btn);
      }
    } else {
      actionsEl.hidden = true;
    }
  }

  function executeConfirmedReload() {
    if (pendingHydrationReload) {
      try {
        sessionStorage.setItem(
          "xmd:hydrated-toast",
          JSON.stringify({
            at: Date.now(),
            route: api.route(),
            meta: `${pendingHydrationReload.sec}s`,
            desc: pendingHydrationReload.summaryDesc
          })
        );
      } catch {
        // Ignore storage errors.
      }
    }
    location.reload();
  }

  function revealPersistentRefreshBar() {
    if (!pendingHydrationReload) return;
    const bar = el("xmd-refresh-bar");
    const txt = el("xmd-refresh-bar-text");
    if (bar && txt) {
      txt.textContent = t("refresh.barCount", { count: pendingHydrationReload.imagesCount });
      bar.hidden = false;
    }
  }

  function resetToIdle() {
    pendingTask = null;
    hideStatusBanner();
    if (pendingHydrationReload) {
      revealPersistentRefreshBar();
    }
    void refreshVaultUi();
  }

  function buildParsedOverviewForCover(parsed) {
    const h2List = parsed.blocks
      .filter((b) => b.kind === "text" && b.blockType === "header-two")
      .map((b) => b.text.trim())
      .filter(Boolean);
    const bodyChars = parsed.blocks
      .map((b) => (b.kind === "text" ? b.text : b.kind === "code" || b.kind === "table" ? b.markdown : ""))
      .join("\n");
    const cjk = (bodyChars.match(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/gu) || []).length;
    const latin = (bodyChars.replace(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/gu, " ").match(/[A-Za-z0-9_]+/gu) || []).length;
    const wordCount = cjk + latin;
    const mins = wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 400)) : 0;

    let subtitle = String(parsed.subtitle || "").trim();
    if (!subtitle && h2List.length > 0) {
      subtitle = h2List.slice(0, 4).join("  ·  ");
    }

    const metaParts = [];
    if (wordCount > 0) metaParts.push(t("card.words", { count: wordCount.toLocaleString() }));
    if (mins > 0) metaParts.push(t("card.readMins", { mins }));
    if (parsed.stats?.images) metaParts.push(t("card.images", { count: parsed.stats.images }));
    if (parsed.stats?.tables) metaParts.push(t("card.tables", { count: parsed.stats.tables }));

    return {
      subtitle,
      badge: h2List.length >= 2 ? t("card.sectionsBadge", { count: h2List.length }) : t("card.defaultBadge"),
      meta: metaParts.join(" · ")
    };
  }

  async function buildExecutionPlan(task, { skipMissingImages = false, signal } = {}) {
    const { parsed, transientEntries = [], baseDir = [], replacements = new Map(), sourceFilename = "" } = task;
    const assetCtx = { transientEntries, baseDir, replacements, sourceFilename };
    const notes = [...(parsed.notes || [])];
    const missing = [];
    let vaultNeedsPerm = null;
    let totalMediaBytes = 0;

    const addBytes = (size) => {
      totalMediaBytes += size || 0;
      if (totalMediaBytes > MAX_TOTAL_MEDIA_BYTES) {
        throw new Error(t("plan.mediaLimit"));
      }
    };

    let coverSpec = null;
    let promotedFirstImageIndex = -1;
    let shouldAutoGenerateCoverCard = false;
    const effectiveCoverMode = settings.coverMode === "first-image" ? "smart" : settings.coverMode || "smart";

    if (effectiveCoverMode === "frontmatter") {
      coverSpec = parsed.cover;
    } else if (effectiveCoverMode === "smart") {
      if (parsed.cover) {
        coverSpec = parsed.cover;
      } else {
        const firstImgIdx = parsed.blocks.findIndex((b) => b.kind === "image");
        if (firstImgIdx >= 0) {
          coverSpec = parsed.blocks[firstImgIdx];
          if (firstImgIdx === parsed.leadingHeroImageIndex) {
            promotedFirstImageIndex = firstImgIdx;
          }
        } else if (parsed.title) {
          shouldAutoGenerateCoverCard = true;
        }
      }
    } else if (effectiveCoverMode === "auto-card") {
      if (parsed.cover) {
        coverSpec = parsed.cover;
      } else if (parsed.title) {
        shouldAutoGenerateCoverCard = true;
      }
    }

    let coverFile = null;
    if (coverSpec) {
      try {
        const rawCover = await api.loadImageFile(coverSpec, assetCtx);
        if (signal?.aborted) throw new Error(t("plan.canceled"));
        const inspected = await api.inspectImage(rawCover, { cover: true });
        addBytes(inspected.file.size);
        coverFile = inspected.file;
      } catch (err) {
        if (err.code === "VAULT_PERMISSION_NEEDED") vaultNeedsPerm = err.vaultName;
        if (!skipMissingImages && parsed.cover) {
          missing.push({ href: coverSpec.href, text: t("plan.coverMissing", { msg: err.message }) });
        } else if (parsed.cover) {
          notes.push(t("plan.coverSkipped", { href: coverSpec.href }));
        }
      }
    } else if (shouldAutoGenerateCoverCard) {
      try {
        const overview = buildParsedOverviewForCover(parsed);
        coverFile = await api.renderCoverCard({
          title: parsed.title,
          subtitle: overview.subtitle,
          badge: overview.badge,
          meta: overview.meta,
          theme: settings.coverTheme || "midnight"
        });
        addBytes(coverFile.size);
      } catch (err) {
        notes.push(t("plan.coverCardFailed", { msg: err.message || t("plan.skipped") }));
      }
    }

    const compiledBlocks = [];
    const imageItems = [];
    let slotCounter = 0;
    let tableCounter = 0;

    for (let i = 0; i < parsed.blocks.length; i += 1) {
      if (signal?.aborted) throw new Error(t("plan.canceled"));
      if (i === promotedFirstImageIndex) continue;
      const blk = parsed.blocks[i];

      if (blk.kind === "image") {
        try {
          const rawFile = await api.loadImageFile(blk, assetCtx);
          const inspected = await api.inspectImage(rawFile, { cover: false });
          addBytes(inspected.file.size);
          const slotId = `slot-${Date.now()}-${slotCounter++}`;
          imageItems.push({
            slotId,
            file: inspected.file,
            animated: inspected.animated
          });
          compiledBlocks.push({
            kind: "image-slot",
            slotId,
            animated: inspected.animated
          });
        } catch (err) {
          if (err.code === "VAULT_PERMISSION_NEEDED") vaultNeedsPerm = err.vaultName;
          if (!skipMissingImages) {
            missing.push({ href: blk.href, text: err.message });
          } else {
            const placeholder = t("plan.imagePlaceholder", { name: blk.alt || blk.href });
            compiledBlocks.push({
              kind: "text",
              blockType: "unstyled",
              depth: 0,
              text: placeholder,
              styles: [],
              links: []
            });
          }
        }
        continue;
      }

      if (blk.kind === "table") {
        tableCounter += 1;
        if (settings.tableMode === "image") {
          const tableFiles = await api.renderTable(blk, tableCounter);
          for (const tf of tableFiles) {
            addBytes(tf.size);
            const slotId = `slot-tbl-${Date.now()}-${slotCounter++}`;
            imageItems.push({ slotId, file: tf, animated: false });
            compiledBlocks.push({ kind: "image-slot", slotId, animated: false });
          }
        } else {
          compiledBlocks.push(blk);
        }
        continue;
      }

      compiledBlocks.push(blk);
    }

    if (missing.length > 0) {
      return {
        ready: false,
        vaultNeedsPerm,
        missing
      };
    }

    return {
      ready: true,
      plan: {
        title: parsed.title,
        coverFile,
        blocks: compiledBlocks,
        imageItems,
        tablesCount: tableCounter,
        notes
      }
    };
  }

  // --- Core Import Orchestrator ---

  async function runImportTask(task, { skipMissingImages = false, explicitMode = "" } = {}) {
    if (busy) return;
    clearStatusTimer();

    let mode = explicitMode || task.defaultMode || "replace";
    if (!explicitMode && task.entry !== "paste" && api.EDIT_PATH.test(api.route())) {
      const status = await api.getDraftStatus();
      if (status.mounted && !status.isEmpty) {
        pendingTask = task;
        showStatus({
          tone: "attention",
          title: t("status.existingDraftTitle"),
          desc: t("status.existingDraftDesc", { name: task.parsed.title || task.sourceFilename || t("status.newDoc") }),
          actions: [
            {
              label: t("status.overwrite"),
              primary: true,
              onClick: () => {
                const t = pendingTask;
                pendingTask = null;
                void runImportTask(t, { explicitMode: "replace" });
              }
            },
            {
              label: t("status.append"),
              primary: false,
              onClick: () => {
                const t = pendingTask;
                pendingTask = null;
                void runImportTask(t, { explicitMode: "append" });
              }
            },
            { label: t("common.cancel"), primary: false, onClick: () => resetToIdle() }
          ]
        });
        return;
      }
    }

    busy = true;
    activeController = new AbortController();
    const { signal } = activeController;

    const cancelAction = [
      {
        label: t("common.cancel"),
        primary: false,
        onClick: () => activeController?.abort()
      }
    ];

    showStatus({
      tone: "info",
      title: t("status.parsing"),
      desc: task.parsed.title || task.sourceFilename || "",
      percent: 8,
      actions: cancelAction,
      dismissible: false
    });

    try {
      const prepared = await buildExecutionPlan(task, { skipMissingImages, signal });
      if (!prepared.ready) {
        busy = false;
        activeController = null;
        pendingTask = { ...task, explicitMode: mode };

        if (prepared.vaultNeedsPerm) {
          showStatus({
            tone: "attention",
            title: t("status.reauthTitle", { name: prepared.vaultNeedsPerm }),
            desc: t("status.reauthDesc"),
            missing: prepared.missing,
            actions: [
              {
                label: t("status.authAndContinue"),
                primary: true,
                onClick: async () => {
                  const ok = await api.requestVaultPermission();
                  await refreshVaultUi();
                  if (ok && pendingTask) {
                    const resume = pendingTask;
                    pendingTask = null;
                    void runImportTask(resume, { explicitMode: resume.explicitMode });
                  }
                }
              },
              {
                label: t("status.skipImages"),
                primary: false,
                onClick: () => {
                  const resume = pendingTask;
                  pendingTask = null;
                  void runImportTask(resume, { skipMissingImages: true, explicitMode: resume.explicitMode });
                }
              },
              { label: t("common.cancel"), primary: false, onClick: () => resetToIdle() }
            ]
          });
          return;
        }

        showStatus({
          tone: "attention",
          title: t("status.missingImagesTitle", { count: prepared.missing.length }),
          desc: t("status.missingImagesDesc"),
          missing: prepared.missing,
          actions: [
            {
              label: t("status.chooseFolder"),
              primary: true,
              onClick: async () => {
                const res = await api.bindVaultDirectory().catch(() => null);
                if (res?.unsupported) {
                  fallbackDirPicker.click();
                  return;
                }
                await refreshVaultUi();
                if (res?.granted && pendingTask) {
                  const resume = pendingTask;
                  pendingTask = null;
                  void runImportTask(resume, { explicitMode: resume.explicitMode });
                }
              }
            },
            {
              label: t("status.skipImages"),
              primary: false,
              onClick: () => {
                const resume = pendingTask;
                pendingTask = null;
                void runImportTask(resume, { skipMissingImages: true, explicitMode: resume.explicitMode });
              }
            },
            { label: t("common.cancel"), primary: false, onClick: () => resetToIdle() }
          ]
        });
        return;
      }

      const result = await api.executeArticleImport(prepared.plan, {
        mode,
        autoCropCover: settings.autoCropCover !== false,
        cursorHint: task.cursorHint || null,
        signal,
        onProgress(info) {
          if (info.stage === "upload") {
            showStatus({
              tone: "info",
              title: info.processing ? t("status.processingGif") : t("status.uploadingImages"),
              meta: `${info.done}/${info.total} · ${info.percent}%`,
              desc: task.parsed.title || "",
              percent: Math.max(12, Math.round(info.percent * 0.85)),
              actions: cancelAction,
              dismissible: false
            });
          }
        },
        onStatus(msg) {
          showStatus({
            tone: "info",
            title: msg,
            desc: task.parsed.title || "",
            percent: 92,
            actions: cancelAction,
            dismissible: false
          });
        }
      });

      busy = false;
      activeController = null;
      pendingTask = null;

      const sec = (result.totalMs / 1000).toFixed(1);
      const sep = i18n?.getLanguage() === "en" ? ", " : "、";
      const sentSep = i18n?.getLanguage() === "en" ? ". " : "。";
      const statItems = [];
      if (result.coverApplied) statItems.push(t("status.statCover"));
      if (result.imagesCount) statItems.push(t("status.statImages", { count: result.imagesCount }));
      if (result.tablesCount) statItems.push(t("status.statTables", { count: result.tablesCount }));
      const statsClause = statItems.length ? t("status.importedClause", { items: statItems.join(sep) }) : t("status.bodyGenerated");

      const postReloadSummary = [
        `${statsClause}${result.saved ? t("status.draftSavedSuffix") : ""}`,
        ...(result.notes || [])
      ]
        .filter(Boolean)
        .join(sentSep);

      if (api.EDIT_PATH.test(api.route())) {
        setTab("outline");
      }

      const needsMediaReload = Boolean((result.autoHydrateMedia && result.saved) || result.manualHydrateHint);
      if (needsMediaReload) {
        pendingHydrationReload = {
          sec,
          summaryDesc: postReloadSummary,
          imagesCount: result.imagesCount || 1
        };
        el("xmd-refresh-bar").hidden = true;

        // If user enabled automatic reload in settings and cloud save is confirmed:
        if (settings.autoReloadImages && result.saved) {
          showStatus({
            tone: "success",
            title: t("status.doneReloadingTitle"),
            meta: `${sec}s`,
            desc: t("status.doneReloadingDesc", { clause: statsClause }),
            percent: 100,
            dismissible: false
          });
          setTimeout(() => executeConfirmedReload(), 450);
          return;
        }

        const noteJoiner = i18n?.getLanguage() === "en" ? "; " : "；";
        const promptNotes = result.notes?.length ? ` (${result.notes.join(noteJoiner)})` : "";
        showStatus({
          tone: "success",
          title: t("status.doneTitle"),
          meta: `${sec}s`,
          desc: result.saved
            ? t("status.doneSavedDesc", { clause: statsClause, notes: promptNotes })
            : t("status.doneUnsavedDesc", { clause: statsClause, notes: promptNotes }),
          actions: [
            {
              label: t("refresh.now"),
              primary: true,
              onClick: () => executeConfirmedReload()
            },
            {
              label: t("refresh.later"),
              primary: false,
              onClick: () => {
                hideStatusBanner();
                revealPersistentRefreshBar();
              }
            }
          ]
        });
        scheduleOutlineRefresh(40);
        return;
      }

      pendingHydrationReload = null;
      el("xmd-refresh-bar").hidden = true;
      showStatus({
        tone: "success",
        title: t("status.doneTitle"),
        meta: `${sec}s`,
        desc: `${postReloadSummary}${i18n?.getLanguage() === "en" ? "." : "。"}`,
        actions: []
      });
      scheduleOutlineRefresh(40);
      scheduleStatusAutoClear(4800);
    } catch (error) {
      busy = false;
      activeController = null;
      const canceled = signal.aborted || /已取消|canceled/iu.test(error?.message || "");
      showStatus({
        tone: canceled ? "info" : "error",
        title: canceled ? t("status.canceledTitle") : t("status.failedTitle"),
        desc: error?.message || t("status.unknownError")
      });
      if (canceled) scheduleStatusAutoClear(2500);
    }
  }

  async function ingestMarkdownText(
    rawText,
    { filename = "", entry = "picker", transientEntries = [], baseDir = [], cursorHint = null } = {}
  ) {
    let parsed;
    try {
      parsed = api.parseMarkdown(rawText, filename, {
        inlineCodeBold: settings.inlineCodeBold !== false
      });
    } catch (error) {
      showStatus({
        tone: "error",
        title: t("status.mdParseFailed"),
        desc: error.message || t("status.mdParseCheck")
      });
      return;
    }

    let defaultMode = "replace";
    if (entry === "paste" && api.EDIT_PATH.test(api.route())) {
      const draftStatus = await api.getDraftStatus();
      const selectedAll = Boolean(cursorHint?.hasSelectionAll || draftStatus.hasSelectionAll);
      if (!draftStatus.isEmpty && !selectedAll) {
        defaultMode = "insert";
      }
    }

    await runImportTask({
      parsed,
      sourceFilename: filename,
      entry,
      defaultMode,
      cursorHint,
      transientEntries,
      baseDir,
      replacements: new Map()
    });
  }

  async function ingestMarkdownFile(file, extra = {}) {
    if (!file) return;
    if (file.size > MAX_MD_BYTES) {
      showStatus({
        tone: "error",
        title: t("status.fileTooLarge"),
        desc: t("status.fileTooLargeDesc")
      });
      return;
    }
    let text;
    try {
      const buf = await file.arrayBuffer();
      text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    } catch {
      showStatus({
        tone: "error",
        title: t("status.readFailed"),
        desc: t("status.readFailedDesc")
      });
      return;
    }
    await ingestMarkdownText(text, {
      filename: file.name,
      ...extra
    });
  }

  // --- Standalone Cover Actions (Inline inside the same dock) ---

  async function runStandaloneCoverTask(rawFile, label = t("coverTask.defaultLabel")) {
    if (busy || !rawFile) return;
    clearStatusTimer();
    busy = true;
    activeController = new AbortController();
    const { signal } = activeController;

    const cancelAction = [{ label: t("common.cancel"), primary: false, onClick: () => activeController?.abort() }];
    showStatus({
      tone: "info",
      title: t("coverTask.running", { label }),
      percent: 35,
      actions: cancelAction,
      dismissible: false
    });

    try {
      const res = await api.setDraftCover(rawFile, {
        autoCrop: settings.autoCropCover !== false,
        signal,
        onStatus(msg) {
          showStatus({
            tone: "info",
            title: msg,
            percent: 78,
            actions: cancelAction,
            dismissible: false
          });
        }
      });

      busy = false;
      activeController = null;

      if (!res?.applied) {
        showStatus({
          tone: "error",
          title: t("coverTask.incomplete"),
          desc: res?.note || t("coverTask.noEntry")
        });
      } else {
        setTab("outline");
        showStatus({
          tone: "success",
          title: t("coverTask.updated"),
          desc: res.saved ? t("coverTask.updatedSaved") : t("coverTask.updatedApplied")
        });
        scheduleStatusAutoClear(3500);
      }
      scheduleOutlineRefresh(50);
    } catch (error) {
      busy = false;
      activeController = null;
      const canceled = signal.aborted || /已取消|canceled/iu.test(error?.message || "");
      showStatus({
        tone: canceled ? "info" : "error",
        title: canceled ? t("coverTask.canceled") : t("coverTask.failed"),
        desc: error?.message || t("coverTask.retry")
      });
    }
  }

  async function handleGenerateTitleCover() {
    if (busy) return;
    const outline = api.collectArticleOutline();
    if (!outline.mounted) {
      showStatus({
        tone: "attention",
        title: t("coverTask.needEditorTitle"),
        desc: t("coverTask.needEditorDesc")
      });
      return;
    }
    if (!outline.title) {
      const ctx = api.editorContext();
      ctx?.title?.focus?.();
      showStatus({
        tone: "attention",
        title: t("coverTask.needTitle"),
        desc: t("coverTask.needTitleDesc")
      });
      scheduleStatusAutoClear(4000);
      return;
    }
    const draftTitle = outline.title;
    const h2Titles = outline.headings.filter((h) => h.level === 1).map((h) => h.text);
    const metaParts = [];
    if (outline.wordCount > 0) {
      metaParts.push(t("card.words", { count: outline.wordCount.toLocaleString() }));
      metaParts.push(t("card.readMins", { mins: outline.readingMinutes }));
    }
    if (outline.imagesCount > 0) metaParts.push(t("card.images", { count: outline.imagesCount }));
    if (outline.tablesCount > 0) metaParts.push(t("card.tables", { count: outline.tablesCount }));
    try {
      const cardFile = await api.renderCoverCard({
        title: draftTitle,
        subtitle: h2Titles.slice(0, 4).join("  ·  "),
        badge: h2Titles.length >= 2 ? t("card.sectionsBadge", { count: h2Titles.length }) : t("card.defaultBadge"),
        meta: metaParts.join(" · "),
        theme: settings.coverTheme || "midnight"
      });
      await runStandaloneCoverTask(cardFile, t("coverTask.generateLabel"));
    } catch (err) {
      showStatus({
        tone: "error",
        title: t("coverTask.generateFailed"),
        desc: err?.message || t("coverTask.retry")
      });
    }
  }

  // --- Live Outline Sync, Scroll-Spy & Dragging ---

  let lastOutlineSig = "";
  let currentOutlineItems = [];
  let outlineRefreshTimer = 0;
  let scrollSpyRaf = 0;

  let suppressOrbClickUntil = 0;

  function applyStoredDockPos() {
    try {
      const raw = localStorage.getItem(DOCK_POS_KEY);
      if (!raw) return;
      const pos = JSON.parse(raw);
      if (typeof pos?.top === "number" && typeof pos?.right === "number") {
        const clampedTop = Math.max(56, Math.min(window.innerHeight - 60, pos.top));
        const clampedRight = Math.max(12, Math.min(window.innerWidth - 58, pos.right));
        dock.style.top = `${clampedTop}px`;
        dock.style.right = `${clampedRight}px`;
      }
    } catch {
      // Ignore storage errors.
    }
  }

  function wireDockDrag() {
    const headerHandle = el("xmd-dock-drag");
    const orbHandle = el("xmd-orb-trigger");
    let pressing = false;
    let dragging = false;
    let activeTarget = null;
    let startX = 0;
    let startY = 0;
    let origTop = 76;
    let origRight = 24;
    let boxW = 46;
    let boxH = 46;

    const onDown = (e, isOrb) => {
      if (e.button !== 0) return;
      if (!isOrb && e.target.closest("button")) return;
      pressing = true;
      dragging = false;
      activeTarget = isOrb ? orbHandle : headerHandle;
      startX = e.clientX;
      startY = e.clientY;
      const rect = dock.getBoundingClientRect();
      origTop = rect.top;
      origRight = window.innerWidth - rect.right;
      boxW = rect.width || 46;
      boxH = rect.height || 46;
    };

    const onMove = (e) => {
      if (!pressing) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 5) return;
        dragging = true;
        preferredOrbRight = null;
        activeTarget?.setPointerCapture?.(e.pointerId);
        dock.dataset.dragging = "true";
      }
      const nextTop = Math.max(56, Math.min(window.innerHeight - boxH - 12, Math.round(origTop + dy)));
      const nextRight = Math.max(12, Math.min(window.innerWidth - boxW - 12, Math.round(origRight - dx)));
      dock.style.top = `${nextTop}px`;
      dock.style.right = `${nextRight}px`;
    };

    const onEnd = () => {
      if (!pressing) return;
      pressing = false;
      if (!dragging) return;
      dragging = false;
      suppressOrbClickUntil = performance.now() + 260;
      delete dock.dataset.dragging;
      try {
        const rect = dock.getBoundingClientRect();
        localStorage.setItem(
          DOCK_POS_KEY,
          JSON.stringify({
            top: Math.round(rect.top),
            right: Math.round(window.innerWidth - rect.right)
          })
        );
      } catch {
        // Ignore storage errors.
      }
    };

    headerHandle.addEventListener("pointerdown", (e) => onDown(e, false));
    orbHandle.addEventListener("pointerdown", (e) => onDown(e, true));
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  }

  function syncCoverIndicators(hasCover) {
    const dot = el("xmd-cover-dot");
    if (dot) dot.hidden = !hasCover;
    const badge = el("xmd-cover-badge");
    if (badge) {
      badge.textContent = hasCover ? t("cover.statusSet") : t("cover.statusUnset");
      badge.dataset.active = hasCover ? "true" : "false";
    }
  }

  function updateOutlineActiveHeading() {
    scrollSpyRaf = 0;
    if (dock.hidden || dock.dataset.collapsed === "true" || activeTab !== "outline" || !currentOutlineItems.length) {
      return;
    }
    let activeIdx = 0;
    const readingLineY = 190;
    for (let i = 0; i < currentOutlineItems.length; i += 1) {
      const target = currentOutlineItems[i].element;
      if (!target || !target.isConnected) continue;
      if (target.getBoundingClientRect().top <= readingLineY) {
        activeIdx = i;
      } else {
        break;
      }
    }
    dock.querySelectorAll(".xmd-outline-item").forEach((li, idx) => {
      const nextVal = idx === activeIdx ? "true" : "false";
      if (li.dataset.active !== nextVal) li.dataset.active = nextVal;
    });
  }

  function refreshOutlineUi() {
    outlineRefreshTimer = 0;
    const onEdit = api.EDIT_PATH.test(api.route());
    if (!onEdit) return;

    const snap = api.collectArticleOutline();
    if (!snap.mounted) return;

    detectTheme();
    syncCoverIndicators(snap.hasCover);

    el("xmd-dock-title").textContent = t("dock.outlineTitle");
    el("xmd-import-pill-text").textContent = t("dock.import");
    const statsEl = el("xmd-dock-stats");
    statsEl.hidden = false;
    const isFoldedPill = dock.dataset.collapsed === "true";
    statsEl.textContent =
      snap.wordCount > 0
        ? isFoldedPill
          ? t("outline.words", { count: snap.wordCount.toLocaleString() })
          : t("outline.wordsAndMin", { count: snap.wordCount.toLocaleString(), mins: snap.readingMinutes })
        : isFoldedPill
          ? ""
          : t("outline.emptyDraft");
    if (!statsEl.textContent) statsEl.hidden = true;

    const isEmptyDraft = !snap.title && !snap.hasCover && snap.wordCount === 0 && snap.imagesCount === 0 && snap.tablesCount === 0;
    el("xmd-empty-dropzone").hidden = !isEmptyDraft;
    el("xmd-outline-list").hidden = isEmptyDraft;

    if (isEmptyDraft) {
      currentOutlineItems = [];
      el("xmd-outline-foot").hidden = true;
      lastOutlineSig = "__empty__";
      return;
    }

    currentOutlineItems = [
      { id: "__top__", level: 0, text: snap.title || t("outline.topItem"), element: snap.titleElement },
      ...snap.headings
    ];

    const sig = JSON.stringify({
      l: i18n?.getLanguage?.() || "zh-CN",
      t: snap.title,
      c: snap.hasCover,
      w: snap.wordCount > 0 ? 1 : 0,
      i: snap.imagesCount,
      tb: snap.tablesCount,
      cd: snap.codesCount,
      h: snap.headings.map((h) => `${h.level}:${h.text}`)
    });

    if (sig !== lastOutlineSig) {
      lastOutlineSig = sig;
      const listEl = el("xmd-outline-list");
      listEl.replaceChildren();

      currentOutlineItems.forEach((item, idx) => {
        const li = document.createElement("li");
        li.className = "xmd-outline-item";
        li.dataset.level = String(item.level);

        const btn = document.createElement("button");
        btn.type = "button";
        const span = document.createElement("span");
        span.className = "xmd-outline-item-text";
        span.textContent = item.text;
        btn.append(span);

        if (item.level === 0) {
          const tag = document.createElement("em");
          tag.className = "xmd-outline-top-tag";
          tag.dataset.ok = snap.hasCover ? "true" : "false";
          tag.textContent = snap.hasCover ? t("cover.tagSet") : t("cover.tagUnset");
          tag.addEventListener("click", (ev) => {
            ev.stopPropagation();
            setTab("cover");
          });
          btn.append(tag);
        }

        btn.addEventListener("click", () => {
          const target = currentOutlineItems[idx]?.element;
          if (target) api.scrollToOutlineElement(target, { alignTop: item.level === 0 });
        });
        li.append(btn);
        listEl.append(li);
      });

      if (snap.headings.length === 0 && snap.wordCount > 0) {
        const hint = document.createElement("li");
        hint.className = "xmd-outline-hint";
        hint.textContent = t("outline.noHeadings");
        listEl.append(hint);
      }

      const footEl = el("xmd-outline-foot");
      const footParts = [];
      if (snap.headings.length) footParts.push(t("outline.footSections", { count: snap.headings.length }));
      if (snap.imagesCount) footParts.push(t("outline.footImages", { count: snap.imagesCount }));
      if (snap.tablesCount) footParts.push(t("outline.footTables", { count: snap.tablesCount }));
      if (snap.codesCount) footParts.push(t("outline.footCodes", { count: snap.codesCount }));
      if (footParts.length) {
        footEl.hidden = false;
        footEl.textContent = footParts.join(" · ");
      } else {
        footEl.hidden = true;
      }
    }

    updateOutlineActiveHeading();
  }

  function scheduleOutlineRefresh(delayMs = 140) {
    if (outlineRefreshTimer) return;
    outlineRefreshTimer = setTimeout(refreshOutlineUi, delayMs);
  }

  // --- Event Listeners ---

  document.addEventListener(
    "paste",
    (event) => {
      if (settings.autoFormatPaste === false) return;
      if (!event.isTrusted || busy || !api.EDIT_PATH.test(api.route()) || !event.clipboardData) return;
      const ctx = api.editorContext();
      if (!ctx) return;
      const inBody = ctx.body.contains(event.target);
      const inEmptyTitle = ctx.title && ctx.title.contains(event.target) && !ctx.title.value.trim();
      if (!inBody && !inEmptyTitle) return;

      if ([...(event.clipboardData.files || [])].some((f) => f.type.startsWith("image/"))) return;

      const mdData = event.clipboardData.getData("text/markdown");
      const plain = event.clipboardData.getData("text/plain");
      const text = mdData || plain;
      if (!text || text.length > MAX_MD_BYTES) return;
      if (!mdData && !api.looksLikeMarkdown(text)) return;

      const cursorHint = inBody ? api.captureCursorHint(ctx, event.target) : null;

      event.preventDefault();
      event.stopImmediatePropagation();
      void ingestMarkdownText(text, { filename: "", entry: "paste", cursorHint });
    },
    true
  );

  document.addEventListener(
    "dragenter",
    (event) => {
      if (!api.isArticleRoute() || busy || !event.dataTransfer?.types?.includes("Files")) return;
      dragDepth += 1;
      detectTheme();
      dropOverlay.hidden = false;
    },
    true
  );

  document.addEventListener(
    "dragover",
    (event) => {
      if (!api.isArticleRoute() || busy || !event.dataTransfer?.types?.includes("Files")) return;
      event.preventDefault();
    },
    true
  );

  document.addEventListener(
    "dragleave",
    () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay.hidden = true;
    },
    true
  );

  document.addEventListener(
    "drop",
    async (event) => {
      dragDepth = 0;
      dropOverlay.hidden = true;
      if (!api.isArticleRoute() || busy || !event.dataTransfer) return;

      const files = [...(event.dataTransfer.files || [])];
      const items = [...(event.dataTransfer.items || [])];
      const hasFolder = items.some((it) => it.webkitGetAsEntry?.()?.isDirectory);
      const hasMd = files.some((f) => /\.(?:md|markdown)$/iu.test(f.name));
      if (!hasFolder && !hasMd) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      const extracted = await api.extractDroppedSources(event.dataTransfer);
      if (!extracted.markdownFile) {
        showStatus({
          tone: "error",
          title: t("status.noMdFound"),
          desc: t("status.noMdFoundDesc")
        });
        return;
      }

      await ingestMarkdownFile(extracted.markdownFile, {
        entry: "drop",
        transientEntries: extracted.assetEntries,
        baseDir: extracted.baseDir
      });
    },
    true
  );

  mdPicker.addEventListener("change", () => {
    const file = mdPicker.files?.[0];
    mdPicker.value = "";
    if (file && !busy) {
      void ingestMarkdownFile(file, { entry: "picker" });
    }
  });

  fallbackDirPicker.addEventListener("change", async () => {
    const files = [...(fallbackDirPicker.files || [])];
    fallbackDirPicker.value = "";
    if (!files.length) return;
    api.setFallbackDirectoryFiles(files);
    await refreshVaultUi();
    if (pendingTask && !busy) {
      const resume = pendingTask;
      pendingTask = null;
      void runImportTask(resume, { explicitMode: resume.explicitMode });
    }
  });

  singleImagePicker.addEventListener("change", () => {
    const file = singleImagePicker.files?.[0];
    singleImagePicker.value = "";
    if (!file || !pendingSingleHref || !pendingTask) return;
    pendingTask.replacements.set(pendingSingleHref, file);
    pendingSingleHref = "";
    const resume = pendingTask;
    pendingTask = null;
    void runImportTask(resume, { explicitMode: resume.explicitMode });
  });

  coverFilePicker.addEventListener("change", () => {
    const file = coverFilePicker.files?.[0];
    coverFilePicker.value = "";
    if (file && !busy) {
      void runStandaloneCoverTask(file, t("coverTask.uploadLabel"));
    }
  });

  dock.addEventListener("click", async (event) => {
    if (performance.now() < suppressOrbClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const themeBtn = event.target.closest("button[data-theme-val]");
    if (themeBtn) {
      settings.coverTheme = themeBtn.dataset.themeVal || "midnight";
      syncSettingsUi();
      await saveSettingsChange();
      return;
    }

    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
      case "expand-orb": {
        const onEdit = api.EDIT_PATH.test(api.route());
        if (onEdit) {
          settings.outlineCollapsed = false;
          await api.request("settings-set", { settings }).catch(() => {});
        }
        setTab("outline");
        void refreshVaultUi();
        break;
      }
      case "pick-md":
        if (!busy) mdPicker.click();
        break;
      case "tab-outline":
        setTab("outline");
        break;
      case "tab-cover":
        setTab(activeTab === "cover" && dock.dataset.collapsed !== "true" ? "outline" : "cover");
        break;
      case "tab-settings":
        setTab(activeTab === "settings" && dock.dataset.collapsed !== "true" ? "outline" : "settings");
        break;
      case "toggle-collapse": {
        const onEdit = api.EDIT_PATH.test(api.route());
        dock.dataset.collapsed = "true";
        syncDockShape();
        if (onEdit) {
          settings.outlineCollapsed = true;
          await api.request("settings-set", { settings }).catch(() => {});
        }
        break;
      }
      case "dismiss-status":
        resetToIdle();
        break;
      case "manual-reload":
        executeConfirmedReload();
        break;
      case "upload-cover":
        if (!busy) coverFilePicker.click();
        break;
      case "generate-cover":
        if (!busy) void handleGenerateTitleCover();
        break;
      case "bind-vault": {
        const status = await api.getVaultStatus();
        if (status.bound && !status.granted) {
          const ok = await api.requestVaultPermission();
          await refreshVaultUi();
          if (ok && pendingTask && !busy) {
            const resume = pendingTask;
            pendingTask = null;
            void runImportTask(resume, { explicitMode: resume.explicitMode });
          }
          break;
        }
        const res = await api.bindVaultDirectory().catch(() => null);
        if (res?.unsupported) {
          fallbackDirPicker.click();
          break;
        }
        await refreshVaultUi();
        break;
      }
      case "clear-vault":
        await api.clearVaultDirectory();
        await refreshVaultUi();
        break;
      case "replace-single":
        pendingSingleHref = btn.dataset.href || "";
        if (pendingSingleHref) singleImagePicker.click();
        break;
      case "probe": {
        const report = await api.getProbeReport?.();
        const blob = new Blob([JSON.stringify(report || {}, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `paperkit-probe-${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        break;
      }
      default:
        break;
    }
  });

  window.addEventListener(
    "scroll",
    () => {
      if (!scrollSpyRaf && !dock.hidden && dock.dataset.collapsed !== "true" && activeTab === "outline") {
        scrollSpyRaf = requestAnimationFrame(updateOutlineActiveHeading);
      }
    },
    { passive: true, capture: true }
  );

  // --- Settings Sync ---

  const optLanguage = el("xmd-opt-language");
  const optTable = el("xmd-opt-table");
  const optCover = el("xmd-opt-cover");
  const optAutoFormatPaste = el("xmd-opt-auto-format-paste");
  const optAutoReload = el("xmd-opt-autoreload");
  const optAutoCrop = el("xmd-opt-autocrop");
  const optInlineCodeBold = el("xmd-opt-inline-code-bold");

  function syncSettingsUi() {
    optLanguage.value = ["auto", "zh-CN", "en"].includes(settings.language) ? settings.language : "auto";
    optTable.value = settings.tableMode || "native";
    const cm = settings.coverMode === "first-image" ? "smart" : settings.coverMode || "smart";
    optCover.value = ["smart", "auto-card", "frontmatter", "none"].includes(cm) ? cm : "smart";
    optAutoFormatPaste.checked = settings.autoFormatPaste !== false;
    optAutoReload.checked = Boolean(settings.autoReloadImages);
    optAutoCrop.checked = settings.autoCropCover !== false;
    optInlineCodeBold.checked = settings.inlineCodeBold !== false;

    const curTheme = settings.coverTheme || "midnight";
    dock.querySelectorAll("button[data-theme-val]").forEach((b) => {
      b.dataset.selected = b.dataset.themeVal === curTheme ? "true" : "false";
    });
    applyTranslations();
  }

  async function saveSettingsChange() {
    settings = {
      ...settings,
      language: optLanguage.value,
      tableMode: optTable.value,
      coverMode: optCover.value,
      autoFormatPaste: optAutoFormatPaste.checked,
      autoReloadImages: optAutoReload.checked,
      autoCropCover: optAutoCrop.checked,
      inlineCodeBold: optInlineCodeBold.checked,
      coverPolicyV2: true
    };
    applyTranslations();
    await refreshVaultUi().catch(() => {});
    lastOutlineSig = "";
    if (api.EDIT_PATH.test(api.route())) refreshOutlineUi();
    await api.request("settings-set", { settings }).catch(() => {});
  }

  optLanguage.addEventListener("change", saveSettingsChange);
  optTable.addEventListener("change", saveSettingsChange);
  optCover.addEventListener("change", saveSettingsChange);
  optAutoFormatPaste.addEventListener("change", saveSettingsChange);
  optAutoReload.addEventListener("change", saveSettingsChange);
  optAutoCrop.addEventListener("change", saveSettingsChange);
  optInlineCodeBold.addEventListener("change", saveSettingsChange);

  // --- Route & Mount Lifecycle ---

  let lastMountedStateKey = "";

  function syncMount() {
    const current = api.route();
    const onArticles = api.isArticleRoute();
    const onEdit = api.EDIT_PATH.test(current);

    if (!onArticles) {
      dock.hidden = true;
      dropOverlay.hidden = true;
      if (busy) activeController?.abort();
      lastMountedStateKey = `${current}::none`;
      return;
    }

    if (!dock.isConnected) {
      detectTheme();
      document.body.append(dock);
      applyStoredDockPos();
    }
    dock.hidden = false;

    const stateKey = `${current}::${onEdit ? "edit" : "list"}`;
    if (stateKey !== lastMountedStateKey) {
      const routeChanged = !lastMountedStateKey.startsWith(`${current}::`);
      lastMountedStateKey = stateKey;
      lastOutlineSig = "";
      if (routeChanged) {
        pendingHydrationReload = null;
        el("xmd-refresh-bar").hidden = true;
      }
      detectTheme();

      if (onEdit) {
        el("xmd-btn-cover").hidden = false;
        el("xmd-btn-fold").hidden = false;
        el("xmd-dock-stats").hidden = false;
        el("xmd-settings-back").textContent = t("common.back");
        activeTab = "outline";
        dock.dataset.collapsed = settings.outlineCollapsed ? "true" : "false";
        el("xmd-view-outline").hidden = false;
        el("xmd-view-cover").hidden = true;
        el("xmd-view-settings").hidden = true;
        el("xmd-btn-cover").dataset.selected = "false";
        el("xmd-btn-settings").dataset.selected = "false";
        syncDockShape();
        void refreshVaultUi();
        scheduleOutlineRefresh(80);
      } else {
        // On /compose/articles list route: default to clean circular floating orb!
        el("xmd-dock-title").textContent = t("brand.name");
        el("xmd-dock-stats").textContent = "";
        el("xmd-dock-stats").hidden = true;
        el("xmd-import-pill-text").textContent = t("dock.import");
        el("xmd-btn-cover").hidden = true;
        el("xmd-btn-fold").hidden = false;
        el("xmd-settings-back").textContent = t("common.back");
        activeTab = "outline";
        dock.dataset.collapsed = "true";
        el("xmd-view-outline").hidden = true;
        el("xmd-view-cover").hidden = true;
        el("xmd-view-settings").hidden = true;
        el("xmd-btn-settings").dataset.selected = "false";
        syncDockShape();
      }
    } else if (onEdit) {
      scheduleOutlineRefresh(120);
    }
  }

  async function init() {
    document.body.append(dropOverlay, dock, mdPicker, fallbackDirPicker, singleImagePicker, coverFilePicker);
    applyTranslations();
    wireDockDrag();

    // Mount immediately without waiting for async storage / IndexedDB calls!
    syncMount();
    new MutationObserver(syncMount).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("popstate", syncMount);
    window.addEventListener("resize", () => {
      applyStoredDockPos();
      syncDockShape();
    });
    setInterval(syncMount, 750);

    document.addEventListener("input", () => {
      if (api.EDIT_PATH.test(api.route())) scheduleOutlineRefresh(220);
    });

    const loaded = await api.request("settings-get").catch(() => null);
    if (loaded) {
      settings = { ...settings, ...loaded };
      if (!loaded.coverPolicyV2) {
        if (!loaded.coverMode || loaded.coverMode === "frontmatter") {
          settings.coverMode = "smart";
        }
        settings.coverPolicyV2 = true;
        await api.request("settings-set", { settings }).catch(() => {});
      }
    }

    syncSettingsUi();
    await refreshVaultUi().catch(() => {});
    lastMountedStateKey = "";
    syncMount();

    globalThis.chrome?.storage?.onChanged?.addListener((changes, areaName) => {
      if (areaName !== "local" || !changes["xmd:settings:v2"]) return;
      const next = changes["xmd:settings:v2"].newValue;
      if (next && typeof next === "object") {
        settings = { ...settings, ...next };
        syncSettingsUi();
        void refreshVaultUi().catch(() => {});
        lastOutlineSig = "";
        if (api.EDIT_PATH.test(api.route())) refreshOutlineUi();
      }
    });

    try {
      const rawToast = sessionStorage.getItem("xmd:hydrated-toast");
      if (rawToast) {
        sessionStorage.removeItem("xmd:hydrated-toast");
        const toast = JSON.parse(rawToast);
        if (toast && Date.now() - toast.at < 30000 && toast.route === api.route()) {
          showStatus({
            tone: "success",
            title: t("status.doneTitle"),
            meta: toast.meta || "",
            desc: toast.desc ? `${toast.desc}${i18n?.getLanguage() === "en" ? "." : "。"}` : ""
          });
          scheduleStatusAutoClear(4500);
        }
      }
    } catch {
      // Ignore malformed sessionStorage data.
    }
  }

  void init();
})();
