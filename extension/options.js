(() => {
  "use strict";

  const SETTINGS_KEY = "xmd:settings:v2";
  const DEFAULT_SETTINGS = {
    language: "auto",
    tableMode: "native",
    coverMode: "smart",
    coverTheme: "midnight",
    autoFormatPaste: true,
    autoCropCover: true,
    inlineCodeBold: true,
    autoReloadImages: false,
    coverPolicyV2: true
  };

  const i18n = globalThis.xMdI18n;
  const $ = (id) => document.getElementById(id);

  let settings = { ...DEFAULT_SETTINGS };
  let savedTimer = 0;

  function applyTranslations() {
    i18n.setLanguage(settings.language);
    document.documentElement.lang = i18n.getLanguage();
    $("pk-brand-name").textContent = i18n.t("brand.name");
    $("pk-brand-tagline").textContent = i18n.t("brand.tagline");
    $("pk-saved-badge").textContent = i18n.t("common.saved");
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = i18n.t(node.dataset.i18n);
    });
  }

  function syncUi() {
    $("pk-opt-language").value = ["auto", "zh-CN", "en"].includes(settings.language) ? settings.language : "auto";
    const cm = settings.coverMode === "first-image" ? "smart" : settings.coverMode || "smart";
    $("pk-opt-cover").value = ["smart", "auto-card", "frontmatter", "none"].includes(cm) ? cm : "smart";
    $("pk-opt-table").value = settings.tableMode === "image" ? "image" : "native";
    $("pk-opt-auto-format-paste").checked = settings.autoFormatPaste !== false;
    $("pk-opt-autoreload").checked = Boolean(settings.autoReloadImages);
    $("pk-opt-autocrop").checked = settings.autoCropCover !== false;
    $("pk-opt-inline-code-bold").checked = settings.inlineCodeBold !== false;

    const curTheme = settings.coverTheme || "midnight";
    document.querySelectorAll("#pk-theme-pills button[data-theme-val]").forEach((btn) => {
      btn.dataset.selected = btn.dataset.themeVal === curTheme ? "true" : "false";
    });
    applyTranslations();
  }

  function flashSaved() {
    const badge = $("pk-saved-badge");
    badge.hidden = false;
    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      badge.hidden = true;
    }, 1500);
  }

  async function saveSettings(patch = {}) {
    const stored = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
    const base = stored && typeof stored === "object" ? stored : {};
    settings = {
      ...DEFAULT_SETTINGS,
      ...base,
      ...settings,
      ...patch,
      coverPolicyV2: true
    };
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    syncUi();
    flashSaved();
  }

  async function init() {
    const ver = chrome.runtime?.getManifest?.().version;
    if (ver) $("pk-ver").textContent = `v${ver}`;

    const stored = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
    if (stored && typeof stored === "object") {
      settings = { ...DEFAULT_SETTINGS, ...stored };
      if (!stored.coverPolicyV2) {
        if (!stored.coverMode || stored.coverMode === "frontmatter") {
          settings.coverMode = "smart";
        }
        settings.coverPolicyV2 = true;
      }
    }
    syncUi();

    $("pk-opt-language").addEventListener("change", (e) => {
      void saveSettings({ language: e.target.value });
    });
    $("pk-opt-cover").addEventListener("change", (e) => {
      void saveSettings({ coverMode: e.target.value });
    });
    $("pk-opt-table").addEventListener("change", (e) => {
      void saveSettings({ tableMode: e.target.value });
    });
    $("pk-opt-auto-format-paste").addEventListener("change", (e) => {
      void saveSettings({ autoFormatPaste: e.target.checked });
    });
    $("pk-opt-autoreload").addEventListener("change", (e) => {
      void saveSettings({ autoReloadImages: e.target.checked });
    });
    $("pk-opt-autocrop").addEventListener("change", (e) => {
      void saveSettings({ autoCropCover: e.target.checked });
    });
    $("pk-opt-inline-code-bold").addEventListener("change", (e) => {
      void saveSettings({ inlineCodeBold: e.target.checked });
    });

    $("pk-theme-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-theme-val]");
      if (!btn) return;
      void saveSettings({ coverTheme: btn.dataset.themeVal || "midnight" });
    });

    $("pk-open-articles").addEventListener("click", () => {
      void chrome.tabs.create({ url: "https://x.com/compose/articles" });
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local" || !changes[SETTINGS_KEY]) return;
      const next = changes[SETTINGS_KEY].newValue;
      if (next && typeof next === "object") {
        settings = { ...DEFAULT_SETTINGS, ...next };
        syncUi();
      }
    });
  }

  void init();
})();
