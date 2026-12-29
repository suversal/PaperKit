(() => {
  "use strict";

  const api = (globalThis.xMd = globalThis.xMd || {});
  const t = (key, vars) => (globalThis.xMdI18n ? globalThis.xMdI18n.t(key, vars) : key);

  const LIST_PATH = "/compose/articles";
  const ARTICLE_ROUTE_RE = /^\/(?:compose\/articles?(?:\/.*)?|i\/(?:jf\/)?articles?(?:\/.*)?|articles?(?:\/.*)?)$/iu;
  const EDIT_PATH_RE = /^\/(?:compose\/articles?|i\/(?:jf\/)?articles?|articles?)\/(?:edit\/[^/?#]+|new$|[0-9]{8,}$)/iu;
  const CREATE_SELECTOR =
    'main button[aria-label="create"], main button[aria-label="Create"], main button[aria-label="创建"], main button[aria-label="Write"], main button[aria-label="撰写"], button[aria-label="Write"], a[href*="/compose/articles"]';
  const COMPOSER_SELECTOR =
    '[data-article-part="body"][contenteditable="true"], .x-article-editor[contenteditable="true"], [data-lexical-editor="true"][contenteditable="true"], [data-testid="composer"][contenteditable="true"], .public-DraftEditor-content[contenteditable="true"]:not([data-testid^="tweetTextarea"])';
  const BUTTON_SELECTOR = 'button, [role="button"]';
  const IMAGE_PREVIEW_SELECTOR = 'img, [role="img"], [style*="background-image"]';

  const route = () => location.pathname.replace(/\/$/u, "");
  const visible = (el) => Boolean(el?.getClientRects?.().length);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const norm = (val) => String(val ?? "").replace(/[\u200B\uFEFF]/gu, "").replace(/\s+/gu, " ").trim();

  async function until(check, timeoutMs, message, signal) {
    const deadline = performance.now() + timeoutMs;
    while (performance.now() < deadline) {
      if (signal?.aborted) throw new Error(t("plan.canceled"));
      const res = await check();
      if (res) return res;
      await wait(45);
    }
    throw new Error(message);
  }

  function findTitleField(region) {
    if (!region) return null;
    return (
      region.querySelector('[data-article-part="title"]') ||
      region.querySelector('textarea[name="文章标题"], textarea[name="Article Title"]') ||
      region.querySelector('input[name="文章标题"], input[name="Article Title"]') ||
      region.querySelector('textarea[placeholder*="标题"], textarea[placeholder*="Title" i]') ||
      region.querySelector('input[placeholder*="标题"], input[placeholder*="Title" i]') ||
      region.querySelector('[data-testid*="article-title" i] textarea, [data-testid*="article-title" i] input') ||
      region.querySelector("textarea[placeholder][maxlength]")
    );
  }

  function locateComposerElements() {
    const candidates = [
      ...document.querySelectorAll(`main ${COMPOSER_SELECTOR}`),
      ...document.querySelectorAll(COMPOSER_SELECTOR)
    ];
    for (const body of candidates) {
      if (!visible(body)) continue;
      const root = body.querySelector('[data-contents="true"]') || body;
      const region = body.closest("section") || body.closest("main") || document.body;
      const title = findTitleField(region) || findTitleField(document.querySelector("main") || document.body);
      if (EDIT_PATH_RE.test(route()) || title) {
        return { body, root, title, region };
      }
    }
    // Fallback if X changed data-testid/class on the contenteditable body while keeping Article Title field
    const mainEl = document.querySelector("main");
    const fallbackTitle = findTitleField(mainEl);
    if (fallbackTitle && visible(fallbackTitle)) {
      const editables = [...mainEl.querySelectorAll('[contenteditable="true"]:not([data-testid^="tweetTextarea"])')].filter(visible);
      const body = editables.find((el) => el.querySelector('[data-contents="true"]')) || editables[0];
      if (body) {
        const root = body.querySelector('[data-contents="true"]') || body;
        const region = body.closest("section") || mainEl;
        return { body, root, title: fallbackTitle, region };
      }
    }
    return null;
  }

  const EDIT_PATH = {
    test: (p = route()) => EDIT_PATH_RE.test(p) || (p === route() && Boolean(locateComposerElements()))
  };

  const isArticleRoute = () => ARTICLE_ROUTE_RE.test(route()) || Boolean(locateComposerElements());

  function editorContext() {
    return locateComposerElements();
  }

  function captureCursorHint(ctx, eventTarget) {
    if (!ctx?.body) return null;
    const body = ctx.body;
    const container = ctx.root || body;
    const sel = window.getSelection?.();
    const anchorNode = sel && sel.rangeCount > 0 && body.contains(sel.anchorNode) ? sel.anchorNode : null;
    const anchorOffset = anchorNode ? sel.anchorOffset : -1;
    const focusNode = sel && sel.rangeCount > 0 && body.contains(sel.focusNode) ? sel.focusNode : null;
    const focusOffset = focusNode ? sel.focusOffset : -1;

    const resolveChildPos = (node, offset) => {
      if (!node || !body.contains(node)) return null;
      if (node === container || node === body) {
        const children = container.children || [];
        const childCount = children.length;
        const clampedOffset = Math.max(0, Math.min(Number(offset) || 0, childCount));
        return {
          atRootOffset: clampedOffset,
          blockIndex: childCount > 0 ? Math.min(clampedOffset, childCount - 1) : 0,
          blockKey: "",
          atBlockStart: false,
          atBlockEnd: false,
          blockText: ""
        };
      }
      let cur = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
      let offsetKeyEl = cur?.closest?.("[data-offset-key]") || null;
      while (cur && cur.parentElement && cur.parentElement !== container) {
        cur = cur.parentElement;
      }
      if (!cur || cur.parentElement !== container) return null;
      const idx = Array.prototype.indexOf.call(container.children, cur);
      if (idx < 0) return null;

      if (!offsetKeyEl) offsetKeyEl = cur.querySelector?.("[data-offset-key]") || null;
      const rawOffsetKey = offsetKeyEl?.getAttribute("data-offset-key") || "";
      const blockKey = rawOffsetKey ? rawOffsetKey.split("-")[0] : "";
      const blockText = norm(cur.textContent || "");

      let atBlockStart = false;
      let atBlockEnd = false;
      if (sel && sel.rangeCount > 0 && node === sel.anchorNode && sel.isCollapsed) {
        try {
          const rangeBefore = document.createRange();
          rangeBefore.selectNodeContents(cur);
          rangeBefore.setEnd(node, offset);
          const beforeText = rangeBefore.toString().replace(/[\u200B\uFEFF]/gu, "");
          const totalText = (cur.textContent || "").replace(/[\u200B\uFEFF]/gu, "");
          atBlockStart = beforeText.length === 0;
          atBlockEnd = beforeText.length >= totalText.length;
        } catch {
          // Ignore range errors.
        }
      }

      return {
        atRootOffset: -1,
        blockIndex: idx,
        blockKey,
        atBlockStart,
        atBlockEnd,
        blockText: blockText.slice(0, 120)
      };
    };

    const pos =
      resolveChildPos(anchorNode, anchorOffset) ||
      resolveChildPos(focusNode, focusOffset) ||
      resolveChildPos(eventTarget, 0);

    if (!pos) return null;

    let hasSelectionAll = false;
    if (sel && !sel.isCollapsed && anchorNode && focusNode) {
      const selLen = String(sel.toString() || "").replace(/\s+/gu, "").length;
      const bodyLen = String(body.innerText || body.textContent || "").replace(/\s+/gu, "").length;
      if (bodyLen > 0 && selLen >= bodyLen) {
        hasSelectionAll = true;
      }
    }

    return {
      ...pos,
      totalBlocks: (container.children || []).length,
      hasSelectionAll
    };
  }

  function fitGraphemes(text, maxLen = 100) {
    const clean = String(text || "").trim();
    if (!maxLen || maxLen < 0 || clean.length <= maxLen) return { value: clean, truncated: false };
    let fitted = "";
    for (const { segment } of new Intl.Segmenter().segment(clean)) {
      if (fitted.length + segment.length > maxLen) break;
      fitted += segment;
    }
    return { value: fitted.trimEnd(), truncated: fitted.length < clean.length };
  }

  function setNativeInputValue(input, value) {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function setNativeFileInput(input, file) {
    const dt = new DataTransfer();
    dt.items.add(file);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files")?.set;
    if (setter) setter.call(input, dt.files);
    else input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function findMatchingButton(root, names) {
    const targets = names.map((n) => n.toLowerCase());
    return [...root.querySelectorAll(BUTTON_SELECTOR)].find((node) => {
      if (!visible(node) || node.disabled || node.getAttribute("aria-disabled") === "true") return false;
      const candidates = [node.getAttribute("aria-label"), node.getAttribute("title"), node.textContent].map((v) =>
        norm(v).toLowerCase()
      );
      return candidates.some((c) => targets.includes(c));
    });
  }

  function findCoverFileInput(ctx) {
    if (!ctx?.region) return null;
    const scope = ctx.region.closest("main") || ctx.region;
    const inputs = [...scope.querySelectorAll('input[type="file"][data-testid="fileInput"], input[type="file"]')].filter(
      (el) => !el.closest('[role="dialog"]')
    );
    if (!inputs.length) return null;
    if (!ctx.body) return inputs[0];
    // Strictly match the file input positioned above the body composer (the cover banner slot)
    return (
      inputs.find((el) => Boolean(el.compareDocumentPosition(ctx.body) & Node.DOCUMENT_POSITION_FOLLOWING)) || null
    );
  }

  function isCoverBannerPreview(el) {
    if (!el || !visible(el)) return false;
    if (el.closest('[data-article-part="byline"], [data-article-part="header-start"], [data-article-part="header-end"]')) {
      return false;
    }
    const src = el.getAttribute("src") || el.style?.backgroundImage || "";
    if (/profile_images/iu.test(src)) return false;
    const rect = el.getBoundingClientRect?.();
    if (rect && (rect.width < 120 || rect.height < 60)) return false;
    return true;
  }

  function hasCoverMedia(ctx) {
    if (!ctx?.region) return false;
    const removeBtn = findMatchingButton(ctx.region, [
      "移除照片",
      "删除照片",
      "移除封面",
      "删除封面",
      "Remove photo",
      "Remove image",
      "Remove cover"
    ]);
    if (
      removeBtn &&
      (!ctx.body || Boolean(removeBtn.compareDocumentPosition(ctx.body) & Node.DOCUMENT_POSITION_FOLLOWING))
    ) {
      return true;
    }
    const addCoverBtn = findMatchingButton(ctx.region, ["添加封面", "Add cover", "Add cover image"]);
    if (
      addCoverBtn &&
      (!ctx.body || Boolean(addCoverBtn.compareDocumentPosition(ctx.body) & Node.DOCUMENT_POSITION_FOLLOWING))
    ) {
      return false;
    }
    const input = findCoverFileInput(ctx);
    for (
      let node = input?.parentElement;
      node && node !== ctx.region && !node.contains(ctx.body) && (!ctx.title || !node.contains(ctx.title));
      node = node.parentElement
    ) {
      const previews = [...node.querySelectorAll(IMAGE_PREVIEW_SELECTOR)];
      if (previews.some(isCoverBannerPreview)) return true;
    }
    return false;
  }

  async function getDraftStatus() {
    const ctx = editorContext();
    if (!ctx) return { mounted: false, isEmpty: true, hasTitle: false, hasCover: false, blockCount: 0, hasSelectionAll: false };
    const summary = await api.bridgeCall("editor-summary").catch(() => ({
      mounted: true,
      isEmpty: norm(ctx.body.textContent) === "",
      blockCount: 0,
      hasSelectionAll: false
    }));
    const hasTitle = Boolean(ctx.title?.value?.trim());
    const hasCover = hasCoverMedia(ctx);
    return {
      mounted: true,
      isEmpty: Boolean(summary.isEmpty) && !hasTitle && !hasCover,
      bodyEmpty: Boolean(summary.isEmpty),
      hasTitle,
      hasCover,
      blockCount: summary.blockCount || 0,
      hasSelectionAll: Boolean(summary.hasSelectionAll)
    };
  }

  async function ensureOpenDraft(signal, onStatus) {
    if (EDIT_PATH.test(route())) {
      return until(() => editorContext(), 10000, t("editor.notReady"), signal);
    }
    if (!isArticleRoute()) {
      throw new Error(t("editor.wrongRoute"));
    }

    onStatus?.(t("editor.creatingDraft"));
    const createBtn =
      [...document.querySelectorAll(CREATE_SELECTOR)].find(
        (btn) => visible(btn) && !btn.disabled && btn.getAttribute("aria-disabled") !== "true"
      ) ||
      findMatchingButton(document.querySelector("main") || document.body, [
        "撰写",
        "写文章",
        "新建",
        "创建",
        "Write",
        "Create",
        "New article"
      ]);
    if (!createBtn) {
      throw new Error(t("editor.createBtnMissing"));
    }

    const prevBodies = new Set(document.querySelectorAll(COMPOSER_SELECTOR));
    createBtn.click();

    await until(() => EDIT_PATH.test(route()), 15000, t("editor.createTimeout"), signal);
    return until(
      () => {
        const ctx = editorContext();
        return ctx && !prevBodies.has(ctx.body) ? ctx : null;
      },
      12000,
      t("editor.draftTimeout"),
      signal
    );
  }

  async function applyCoverImage(ctx, coverFile, { autoCrop = true, replaceExisting = true, signal, onStatus } = {}) {
    if (!coverFile || !ctx?.region) return { applied: false };

    // Ensure fast-bridge does not replay an inline body media_id for X's cover upload
    await api.bridgeCall("bypass-upload-replay", { durationMs: 14000 }).catch(() => {});

    if (replaceExisting && hasCoverMedia(ctx)) {
      const removeBtn = findMatchingButton(ctx.region, ["移除照片", "删除照片", "Remove photo", "Remove image"]);
      if (removeBtn && (!ctx.body || Boolean(removeBtn.compareDocumentPosition(ctx.body) & Node.DOCUMENT_POSITION_FOLLOWING))) {
        removeBtn.click();
        await until(() => findCoverFileInput(ctx), 3000, t("editor.resetCoverSlot"), signal).catch(() => {});
      }
    }

    let input = findCoverFileInput(ctx);

    if (!input) {
      const addCoverBtn = findMatchingButton(ctx.region, [
        "添加照片或视频",
        "添加照片",
        "添加封面",
        "Add photos or video",
        "Add photo",
        "Add cover"
      ]);
      if (addCoverBtn && ctx.body && Boolean(addCoverBtn.compareDocumentPosition(ctx.body) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        // Triggering may mount hidden fileInput in some X builds
        input = findCoverFileInput(ctx);
      }
    }

    if (!input) return { applied: false, note: t("editor.noCoverInput") };

    const visibleDialogs = () => [...document.querySelectorAll('[role="dialog"]')].filter(visible);
    const prevDialogs = new Set(visibleDialogs());
    const coverStartedAt = performance.now();

    onStatus?.(t("editor.uploadingCover"));
    setNativeFileInput(input, coverFile);

    let cropDialog = null;
    try {
      cropDialog = await until(
        () =>
          visibleDialogs().find(
            (dlg) => !prevDialogs.has(dlg) && findMatchingButton(dlg, ["应用", "完成", "保存", "Apply", "Done", "Save"])
          ),
        8000,
        t("editor.noCropDialog"),
        signal
      );
    } catch {
      cropDialog = null;
    }

    if (cropDialog) {
      if (autoCrop) {
        await wait(260);
        const applyBtn = findMatchingButton(cropDialog, ["应用", "完成", "保存", "Apply", "Done", "Save"]);
        if (applyBtn) {
          applyBtn.click();
          await until(() => !visible(cropDialog), 10000, t("editor.cropTimeout"), signal).catch(() => {});
        }
      } else {
        onStatus?.(t("editor.manualCrop"));
        await until(() => !visible(cropDialog), 180000, t("editor.manualCropTimeout"), signal);
      }
    }

    // Wait for X to finish uploading the cropped cover blob AND persist ArticleEntityUpdateCoverMedia!
    // Otherwise an immediate location.reload() for inline media hydration would abort the cover save.
    onStatus?.(t("editor.savingCover"));
    const coverSaveTimeout = 15000;
    const coverSaveRes = await api
      .bridgeCall(
        "wait-cover-save",
        { sinceOffsetMs: performance.now() - coverStartedAt, timeoutMs: coverSaveTimeout },
        [],
        coverSaveTimeout + 3000
      )
      .catch(() => ({ saved: false }));

    if (coverSaveRes?.error) {
      return { applied: false, note: t("editor.saveCoverFailed", { msg: coverSaveRes.error }) };
    }
    if (!coverSaveRes?.saved) {
      await until(() => {
        const live = editorContext();
        return live && hasCoverMedia(live);
      }, 4500, t("editor.coverPreviewTimeout"), signal).catch(() => {});
    }

    return { applied: true, saved: Boolean(coverSaveRes?.saved) };
  }

  async function setDraftCover(rawFile, { autoCrop = true, signal, onStatus } = {}) {
    const inspected = await api.inspectImage(rawFile, { cover: true });
    const ctx = await ensureOpenDraft(signal, onStatus);
    return applyCoverImage(ctx, inspected.file, {
      autoCrop,
      replaceExisting: true,
      signal,
      onStatus
    });
  }

  function countArticleWords(text) {
    const clean = String(text || "").replace(/[\u200B\uFEFF]/gu, "");
    if (!clean.trim()) return 0;
    const cjkMatches = clean.match(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/gu);
    const nonCjk = clean.replace(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/gu, " ");
    const latinWords = nonCjk.match(/[A-Za-z0-9_]+(?:[-'.][A-Za-z0-9_]+)*/gu);
    return (cjkMatches ? cjkMatches.length : 0) + (latinWords ? latinWords.length : 0);
  }

  function collectArticleOutline() {
    const ctx = editorContext();
    if (!ctx) {
      return {
        mounted: false,
        title: "",
        hasCover: false,
        wordCount: 0,
        readingMinutes: 0,
        headings: [],
        imagesCount: 0,
        tablesCount: 0,
        codesCount: 0
      };
    }

    const title = norm(ctx.title?.value || "");
    const hasCover = hasCoverMedia(ctx);
    const bodyText = ctx.root.innerText || ctx.root.textContent || "";
    const wordCount = countArticleWords((title ? title + "\n" : "") + bodyText);
    const readingMinutes = wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 400)) : 0;

    const headingNodes = [...ctx.root.querySelectorAll("h1, h2, h3")].filter(
      (node) => !node.closest('[contenteditable="false"], [data-testid="tweet"], table, pre')
    );

    const hasH1 = headingNodes.some((n) => n.tagName === "H1");
    const headings = [];
    for (let i = 0; i < headingNodes.length; i += 1) {
      const node = headingNodes[i];
      const text = norm(node.textContent);
      if (!text) continue;
      const level = hasH1 ? (node.tagName === "H1" ? 1 : 2) : node.tagName === "H3" ? 2 : 1;
      const offsetEl = node.closest("[data-offset-key]") || node.querySelector("[data-offset-key]");
      const id = offsetEl?.getAttribute("data-offset-key") || `h-${i}`;
      headings.push({ id, level, text, element: node });
    }

    // Structural element counts inside editor root
    const tablesCount = ctx.root.querySelectorAll("table").length;
    const codesCount = ctx.root.querySelectorAll(
      'pre, [data-testid="markdown-code-block"], [data-lexical-editor="true"] > code, .x-article-editor > code'
    ).length;
    const mediaFigures = [
      ...ctx.root.querySelectorAll('figure, [data-media-id], [data-lexical-decorator="true"], [contenteditable="false"]')
    ].filter(
      (el) =>
        !el.querySelector("table, pre, hr, [data-testid='tweet']") &&
        Boolean(el.querySelector('img, video, [role="progressbar"]'))
    );
    const imagesCount = mediaFigures.length;

    return {
      mounted: true,
      title,
      titleElement: ctx.title || ctx.body,
      hasCover,
      wordCount,
      readingMinutes,
      headings,
      imagesCount,
      tablesCount,
      codesCount
    };
  }

  function scrollToOutlineElement(targetEl, { alignTop = false } = {}) {
    if (!targetEl || !targetEl.isConnected) return;
    if (alignTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    targetEl.classList.remove("xmd-heading-flash");
    // Force reflow to restart animation on repeated clicks
    void targetEl.offsetWidth;
    targetEl.classList.add("xmd-heading-flash");
    setTimeout(() => {
      targetEl.classList.remove("xmd-heading-flash");
    }, 1500);
  }

  async function executeArticleImport(
    plan,
    { mode = "replace", autoCropCover = true, cursorHint = null, signal, onProgress, onStatus } = {}
  ) {
    const startedAt = performance.now();
    const notes = [...(plan.notes || [])];

    // Step 1: Concurrent pre-upload of all inline images (concurrency = 4)
    let uploadElapsed = 0;
    const mediaIdBySlot = new Map();
    if (plan.imageItems.length > 0) {
      const upStart = performance.now();
      await api.preuploadMediaBatch(plan.imageItems, {
        concurrency: 4,
        signal,
        onProgress(info) {
          onProgress?.({ stage: "upload", ...info });
        }
      });
      uploadElapsed = performance.now() - upStart;

      const failed = [];
      for (const item of plan.imageItems) {
        if (item.mediaId) {
          mediaIdBySlot.set(item.slotId, item.mediaId);
        } else {
          failed.push(`${item.file?.name || t("editor.imageFallbackName")} (${item.uploadError || t("editor.uploadFailedFallback")})`);
        }
      }
      if (failed.length === plan.imageItems.length) {
        throw new Error(t("editor.imageUploadFailed", { msg: failed[0] }));
      }
      if (failed.length > 0) {
        notes.push(t("editor.imagesSkipped", { count: failed.length, list: failed.slice(0, 2).join(", ") }));
      }
    }

    const blocksToInject = plan.blocks.map((blk) =>
      blk.kind === "image-slot" ? { ...blk, mediaId: mediaIdBySlot.get(blk.slotId) || "" } : blk
    );

    // Step 2: Ensure X Article draft editor is open & mounted
    const ctx = await ensureOpenDraft(signal, onStatus);
    const currentStatus = await getDraftStatus();

    // Step 3: Set Article Title (when replacing whole draft or when current title is blank)
    if (plan.title && ctx.title && (mode === "replace" || !currentStatus.hasTitle)) {
      const maxLen = ctx.title.maxLength > 0 ? ctx.title.maxLength : 100;
      const fitted = fitGraphemes(plan.title, maxLen);
      if (fitted.truncated) {
        notes.push(t("editor.titleTruncated", { max: maxLen }));
      }
      setNativeInputValue(ctx.title, fitted.value);
      await wait(60);
    }

    // Step 4: One-shot full-article AST + MEDIA entity injection (< 50ms)
    onStatus?.(t("editor.writingBody"));
    const injectStarted = performance.now();
    const injectResult = await api.bridgeCall(
      "inject-article",
      {
        mode,
        blocks: blocksToInject,
        cursorHint
      },
      [],
      25000
    );
    const injectElapsed = performance.now() - injectStarted;

    // Step 5: Optional cover upload (auto-confirms crop by default so user is never blocked)
    if (plan.coverFile && (mode === "replace" || !currentStatus.hasCover)) {
      const coverRes = await applyCoverImage(ctx, plan.coverFile, {
        autoCrop: autoCropCover,
        signal,
        onStatus
      });
      if (coverRes?.note) notes.push(coverRes.note);
    }

    // Step 6: Wait specifically for verified ArticleEntityUpdateContent carrying our full block count & mediaIds
    onStatus?.(t("editor.savingDraft"));
    const saveTimeout = mediaIdBySlot.size > 0 ? 18000 : 8000;
    const saveRes = await api
      .bridgeCall(
        "wait-autosave",
        { sinceOffsetMs: performance.now() - injectStarted, timeoutMs: saveTimeout },
        [],
        saveTimeout + 3000
      )
      .catch(() => ({ saved: false }));

    if (saveRes?.error) {
      throw new Error(t("editor.saveDraftFailed", { msg: saveRes.error }));
    }

    let autoHydrateMedia = false;
    let manualHydrateHint = false;
    if (mediaIdBySlot.size > 0) {
      if (saveRes?.saved) {
        await wait(350);
        const liveCtx = editorContext();
        const renderedImgs = liveCtx ? liveCtx.body.querySelectorAll("img, video").length : 0;
        const hasSpinners = liveCtx ? liveCtx.body.querySelectorAll('[role="progressbar"]').length > 0 : false;
        if (renderedImgs < mediaIdBySlot.size || hasSpinners) {
          autoHydrateMedia = true;
        }
      } else {
        manualHydrateHint = true;
      }
    }

    return {
      ok: true,
      saved: Boolean(saveRes?.saved),
      coverApplied: Boolean(plan.coverFile),
      autoHydrateMedia,
      manualHydrateHint,
      totalMs: performance.now() - startedAt,
      uploadMs: uploadElapsed,
      injectMs: injectElapsed,
      imagesCount: mediaIdBySlot.size,
      tablesCount: plan.tablesCount || 0,
      blockCount: injectResult?.blockCount || 0,
      notes
    };
  }

  async function getProbeReport() {
    const bridge = await api.bridgeCall("probe-report").catch(() => null);
    return {
      version: globalThis.chrome?.runtime?.getManifest?.().version || "0.5.0",
      bridgeAvailable: Boolean(bridge),
      bridge
    };
  }

  Object.assign(api, {
    LIST_PATH,
    EDIT_PATH,
    route,
    isArticleRoute,
    visible,
    wait,
    editorContext,
    captureCursorHint,
    hasCoverMedia,
    getDraftStatus,
    ensureOpenDraft,
    setDraftCover,
    collectArticleOutline,
    scrollToOutlineElement,
    executeArticleImport,
    getProbeReport
  });
})();
