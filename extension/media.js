(() => {
  "use strict";

  const api = (globalThis.xMd = globalThis.xMd || {});
  const t = (key, vars) => (globalThis.xMdI18n ? globalThis.xMdI18n.t(key, vars) : key);
  const MAX_BYTES = 20 * 1024 * 1024;
  const MAX_DIMENSION = 8192;
  const MAX_PIXELS = 32 * 1024 * 1024;
  const BRIDGE_CHANNEL = "__xmdFastBridge";

  const VAULT_DB_NAME = "xmd-vault-store";
  const VAULT_STORE_NAME = "handles";
  const VAULT_KEY = "primary";
  const SKIP_DIRS = new Set([".git", "node_modules", ".trash", ".obsidian", ".idea", ".vscode", "dist", "build"]);

  let cachedVaultHandle = null;
  let cachedVaultIndex = null;
  let fallbackDirEntries = [];
  let fallbackDirName = "";

  async function request(action, details = {}) {
    if (!globalThis.chrome?.runtime?.sendMessage) {
      throw new Error(t("media.bgDisconnected"));
    }
    let response;
    try {
      response = await chrome.runtime.sendMessage({ source: "x-md", action, ...details });
    } catch {
      throw new Error(t("media.bgReload"));
    }
    if (!response) throw new Error(t("media.bgNoResponse"));
    if (response.error) throw new Error(response.error);
    return response.result;
  }

  // --- Persistent Vault Directory Handle (IndexedDB + File System Access API) ---

  function openVaultDb() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      let settled = false;
      const finish = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(val);
      };
      const timer = setTimeout(() => finish(reject, new Error("IndexedDB open timeout")), 1200);
      const req = indexedDB.open(VAULT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
          db.createObjectStore(VAULT_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close errors.
          }
        };
        if (settled) {
          try {
            db.close();
          } catch {
            // Ignore close errors.
          }
          return;
        }
        finish(resolve, db);
      };
      req.onerror = () => finish(reject, req.error || new Error("IndexedDB open failed"));
      req.onblocked = () => finish(reject, new Error("IndexedDB open blocked"));
    });
  }

  async function loadStoredVaultHandle() {
    if (cachedVaultHandle) return cachedVaultHandle;
    try {
      const db = await openVaultDb();
      const handle = await new Promise((resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, "readonly");
        const req = tx.objectStore(VAULT_STORE_NAME).get(VAULT_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (handle && typeof handle.queryPermission === "function") {
        cachedVaultHandle = handle;
        return handle;
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    return null;
  }

  async function saveStoredVaultHandle(handle) {
    cachedVaultHandle = handle || null;
    cachedVaultIndex = null;
    try {
      const db = await openVaultDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, "readwrite");
        const store = tx.objectStore(VAULT_STORE_NAME);
        if (handle) store.put(handle, VAULT_KEY);
        else store.delete(VAULT_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // Best-effort persistence.
    }
  }

  async function getVaultStatus() {
    if (fallbackDirEntries.length) {
      return { bound: true, name: fallbackDirName || t("media.selectedDir"), granted: true, mode: "files" };
    }
    const handle = await loadStoredVaultHandle();
    if (!handle) return { bound: false, name: "", granted: false, mode: "none" };
    let perm = "prompt";
    try {
      perm = await handle.queryPermission({ mode: "read" });
    } catch {
      perm = "prompt";
    }
    return {
      bound: true,
      name: handle.name || t("media.assetsDir"),
      granted: perm === "granted",
      mode: "handle"
    };
  }

  async function bindVaultDirectory() {
    if (typeof window.showDirectoryPicker !== "function") {
      return { unsupported: true };
    }
    const handle = await window.showDirectoryPicker({ mode: "read" });
    fallbackDirEntries = [];
    fallbackDirName = "";
    await saveStoredVaultHandle(handle);
    return { bound: true, name: handle.name, granted: true };
  }

  async function requestVaultPermission() {
    const handle = await loadStoredVaultHandle();
    if (!handle) return false;
    try {
      const status = await handle.queryPermission({ mode: "read" });
      if (status === "granted") return true;
      const next = await handle.requestPermission({ mode: "read" });
      return next === "granted";
    } catch {
      return false;
    }
  }

  async function clearVaultDirectory() {
    fallbackDirEntries = [];
    fallbackDirName = "";
    await saveStoredVaultHandle(null);
  }

  function setFallbackDirectoryFiles(files) {
    const list = [...(files || [])];
    fallbackDirName = list[0]?.webkitRelativePath?.split("/")[0] || t("media.selectedDir");
    fallbackDirEntries = list.map((file) => {
      const full = (file.webkitRelativePath || file.name).replace(/\\/gu, "/").normalize("NFC");
      const slash = full.indexOf("/");
      const relative = slash >= 0 ? full.slice(slash + 1) : full;
      return { file, full, relative };
    });
  }

  // --- Drag & Drop Folder / Multi-File Reader ---

  function readEntryRecursive(entry, prefix = "") {
    return new Promise((resolve) => {
      if (!entry) {
        resolve([]);
        return;
      }
      if (entry.isFile) {
        entry.file(
          (file) => {
            const rel = (prefix ? `${prefix}/${file.name}` : file.name).normalize("NFC");
            resolve([{ file, full: rel, relative: rel }]);
          },
          () => resolve([])
        );
        return;
      }
      if (entry.isDirectory) {
        if (SKIP_DIRS.has(entry.name)) {
          resolve([]);
          return;
        }
        const reader = entry.createReader();
        const allChildren = [];
        const pump = () => {
          reader.readEntries(
            async (batch) => {
              if (!batch.length) {
                const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
                const nested = await Promise.all(batch.length ? [] : allChildren.map((child) => readEntryRecursive(child, nextPrefix)));
                resolve(nested.flat());
                return;
              }
              allChildren.push(...batch);
              pump();
            },
            () => resolve([])
          );
        };
        pump();
        return;
      }
      resolve([]);
    });
  }

  async function extractDroppedSources(dataTransfer) {
    const items = [...(dataTransfer?.items || [])];
    const entries = items.map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
    let collected = [];
    if (entries.length) {
      const nested = await Promise.all(entries.map((entry) => readEntryRecursive(entry, "")));
      collected = nested.flat();
      // If a single top-level folder was dropped, also strip its root folder prefix for convenience.
      if (entries.length === 1 && entries[0].isDirectory) {
        const rootPrefix = `${entries[0].name.normalize("NFC")}/`;
        collected = collected.map((item) => ({
          ...item,
          relative: item.full.startsWith(rootPrefix) ? item.full.slice(rootPrefix.length) : item.full
        }));
      }
    } else {
      collected = [...(dataTransfer?.files || [])].map((file) => {
        const name = file.name.normalize("NFC");
        return { file, full: name, relative: name };
      });
    }

    const mdCandidates = collected.filter(({ file }) => /\.(?:md|markdown|txt)$/iu.test(file.name));
    // Prefer .md/.markdown over .txt, and shallower paths (e.g. index.md / README.md at root)
    mdCandidates.sort((a, b) => {
      const aMd = /\.(?:md|markdown)$/iu.test(a.file.name) ? 0 : 1;
      const bMd = /\.(?:md|markdown)$/iu.test(b.file.name) ? 0 : 1;
      if (aMd !== bMd) return aMd - bMd;
      return a.relative.split("/").length - b.relative.split("/").length;
    });

    const primaryMd = mdCandidates[0] || null;
    const baseDir = primaryMd
      ? primaryMd.relative.includes("/")
        ? primaryMd.relative.split("/").slice(0, -1)
        : []
      : [];
    const assetEntries = collected.filter((entry) => entry !== primaryMd);
    return {
      markdownFile: primaryMd?.file || null,
      assetEntries,
      baseDir
    };
  }

  // --- Path Normalization & Local Asset Lookup ---

  function normalizeRelativeSegments(rawHref, baseSegments = []) {
    let decoded;
    try {
      decoded = decodeURIComponent(String(rawHref || "").trim().replace(/^<|>$/gu, ""));
    } catch {
      decoded = String(rawHref || "").trim();
    }
    // Strip query/hash parameters sometimes appended to local markdown image paths (e.g. pic.png?raw=1)
    decoded = decoded.split(/[?#]/u, 1)[0];
    if (/^(?:[a-z]+:)/iu.test(decoded) || decoded.includes("\0")) {
      throw new Error(t("media.unsupportedPath", { href: rawHref }));
    }
    const isRootRelative = decoded.startsWith("/") || decoded.startsWith("\\");
    const parts = isRootRelative ? [] : [...baseSegments];
    for (const seg of decoded.replace(/\\/gu, "/").normalize("NFC").split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        if (parts.length) parts.pop();
      } else {
        parts.push(seg);
      }
    }
    return parts;
  }

  function findInEntryList(entries, targetPath, basename, allowSuffixMatch) {
    if (!entries?.length) return null;
    const exact = entries.find((e) => e.relative === targetPath || e.full === targetPath);
    if (exact) return exact.file;
    const suffixTarget = "/" + targetPath;
    const bySuffix = entries.filter((e) => e.relative.endsWith(suffixTarget) || e.full.endsWith(suffixTarget));
    if (bySuffix.length === 1) return bySuffix[0].file;
    if (allowSuffixMatch) {
      const byBase = entries.filter(
        (e) => e.relative === basename || e.relative.endsWith("/" + basename) || e.file.name.normalize("NFC") === basename
      );
      if (byBase.length >= 1) {
        byBase.sort((a, b) => a.relative.length - b.relative.length);
        return byBase[0].file;
      }
    }
    return null;
  }

  async function tryGetFileBySegments(rootHandle, segments) {
    if (!segments.length) return null;
    let dir = rootHandle;
    for (let i = 0; i < segments.length - 1; i += 1) {
      try {
        dir = await dir.getDirectoryHandle(segments[i]);
      } catch {
        return null;
      }
    }
    try {
      const fileHandle = await dir.getFileHandle(segments.at(-1));
      return await fileHandle.getFile();
    } catch {
      return null;
    }
  }

  async function buildVaultIndex(rootHandle) {
    if (cachedVaultIndex && cachedVaultIndex.handle === rootHandle) {
      return cachedVaultIndex.entries;
    }
    const entries = [];
    const queue = [{ dir: rootHandle, prefix: "", depth: 0 }];
    const MAX_FILES = 6000;
    const MAX_DEPTH = 8;

    while (queue.length && entries.length < MAX_FILES) {
      const { dir, prefix, depth } = queue.shift();
      try {
        for await (const [name, entry] of dir.entries()) {
          const normName = name.normalize("NFC");
          if (entry.kind === "directory") {
            if (depth < MAX_DEPTH && !SKIP_DIRS.has(normName) && !normName.startsWith(".")) {
              queue.push({
                dir: entry,
                prefix: prefix ? `${prefix}/${normName}` : normName,
                depth: depth + 1
              });
            }
          } else if (entry.kind === "file" && /\.(?:png|jpe?g|gif|webp|avif|svg)$/iu.test(normName)) {
            const rel = prefix ? `${prefix}/${normName}` : normName;
            entries.push({ handle: entry, relative: rel, name: normName });
            if (entries.length >= MAX_FILES) break;
          }
        }
      } catch {
        // Ignore unreadable subdirectories.
      }
    }

    cachedVaultIndex = { handle: rootHandle, entries };
    return entries;
  }

  async function resolveLocalImage(imgBlock, context = {}) {
    const { transientEntries = [], baseDir = [], replacements = new Map(), sourceFilename = "" } = context;
    if (replacements.has(imgBlock.href)) {
      return replacements.get(imgBlock.href);
    }

    const segments = normalizeRelativeSegments(imgBlock.href, imgBlock.wiki ? [] : baseDir);
    const targetPath = segments.join("/");
    const basename = segments.at(-1) || "";

    // 1. Dropped sibling/folder files
    const fromDropped = findInEntryList(transientEntries, targetPath, basename, true);
    if (fromDropped) return fromDropped;

    // 2. Fallback <input webkitdirectory> files
    if (fallbackDirEntries.length) {
      let mdBase = [];
      if (sourceFilename && !imgBlock.wiki) {
        const matchedMd = fallbackDirEntries.filter((e) => e.file.name.normalize("NFC") === sourceFilename.normalize("NFC"));
        if (matchedMd.length === 1 && matchedMd[0].relative.includes("/")) {
          mdBase = matchedMd[0].relative.split("/").slice(0, -1);
        }
      }
      const adjustedTarget = mdBase.length ? normalizeRelativeSegments(imgBlock.href, mdBase).join("/") : targetPath;
      const fromFallback = findInEntryList(fallbackDirEntries, adjustedTarget, basename, true);
      if (fromFallback) return fromFallback;
    }

    // 3. Persistent FileSystemDirectoryHandle (Obsidian Vault / Asset Root)
    const vaultHandle = await loadStoredVaultHandle();
    if (vaultHandle) {
      let perm = "prompt";
      try {
        perm = await vaultHandle.queryPermission({ mode: "read" });
      } catch {
        perm = "prompt";
      }
      if (perm !== "granted") {
        const err = new Error(t("media.vaultPerm", { name: vaultHandle.name }));
        err.code = "VAULT_PERMISSION_NEEDED";
        err.vaultName = vaultHandle.name;
        throw err;
      }

      // Fast direct path lookup first (also check stripped prefix if user bound e.g. 'assets' directly while href is 'assets/foo.png')
      const direct = await tryGetFileBySegments(vaultHandle, segments);
      if (direct) return direct;
      if (segments.length > 1 && segments[0].toLowerCase() === vaultHandle.name.normalize("NFC").toLowerCase()) {
        const stripped = await tryGetFileBySegments(vaultHandle, segments.slice(1));
        if (stripped) return stripped;
      }

      // Search vault index (handles Obsidian ![[image.png]] or .md nested inside a subfolder of the vault!)
      const index = await buildVaultIndex(vaultHandle);
      const suffix = "/" + targetPath;
      let match =
        index.find((e) => e.relative === targetPath) ||
        index.find((e) => e.relative.endsWith(suffix)) ||
        index.find((e) => e.name === basename);
      if (match) {
        return match.handle.getFile();
      }
    }

    const err = new Error(t("media.localNotFound", { href: imgBlock.href }));
    err.code = vaultHandle || fallbackDirEntries.length ? "LOCAL_ASSET_NOT_FOUND" : "NO_VAULT_BOUND";
    err.href = imgBlock.href;
    throw err;
  }

  // --- Image Decoding, Format Transcoding & HiDPI Table Rendering ---

  function formatOf(bytes) {
    const ascii = (start, end) => String.fromCharCode(...bytes.subarray(start, end));
    if (bytes[0] === 137 && ascii(1, 8) === "PNG\r\n\x1a\n") return "png";
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
    if (["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "gif";
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
      return ascii(12, 16) === "VP8X" && bytes[20] & 2 ? "animated-webp" : "webp";
    }
    if (ascii(4, 8) === "ftyp") {
      const boxEnd = Math.min(bytes.length, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0));
      const brands = [ascii(8, 12)];
      for (let offset = 16; offset + 4 <= boxEnd; offset += 4) brands.push(ascii(offset, offset + 4));
      if (brands.includes("avis")) return "animated-avif";
      if (brands.includes("avif")) return "avif";
    }
    if (/<svg(?:\s|>)/iu.test(new TextDecoder().decode(bytes))) return "svg";
    return "";
  }

  async function validateStaticSvg(file) {
    const text = await file.text();
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const root = doc.documentElement;
    if (
      root.localName !== "svg" ||
      root.namespaceURI !== "http://www.w3.org/2000/svg" ||
      doc.doctype ||
      doc.querySelector("parsererror, script, foreignObject")
    ) {
      throw new Error(t("media.svgInvalid"));
    }
  }

  function canvasToFile(canvas, name) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error(t("media.pngConvertFailed")));
        if (blob.size > MAX_BYTES) return reject(new Error(t("media.pngTooLarge")));
        resolve(new File([blob], name, { type: "image/png" }));
      }, "image/png");
    });
  }

  async function decodeImage(file) {
    if (typeof createImageBitmap === "function" && file.type !== "image/svg+xml") {
      try {
        const bitmap = await createImageBitmap(file);
        return { drawable: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
      } catch {
        // Fall through to HTMLImageElement decoding.
      }
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      return {
        drawable: image,
        width: image.naturalWidth || 800,
        height: image.naturalHeight || 600,
        close: () => URL.revokeObjectURL(url)
      };
    } catch {
      URL.revokeObjectURL(url);
      throw new Error(t("media.decodeFailed", { name: file.name }));
    }
  }

  async function inspectImage(file, { cover = false } = {}) {
    if (!file?.size || file.size > MAX_BYTES) {
      throw new Error(t("media.emptyOrLarge", { name: file?.name || t("media.unnamed") }));
    }
    const header = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
    const format = formatOf(header);
    if (!["png", "jpeg", "gif", "webp", "avif", "svg"].includes(format)) {
      throw new Error(t("media.unsupportedFormat", { name: file.name }));
    }
    if (format === "svg") await validateStaticSvg(file);

    const ext = format === "jpeg" ? "jpg" : format;
    const stem = (file.name || "image").replace(/\.[^.]*$/u, "") || "image";
    const typedFile = new File([file], `${stem}.${ext}`, {
      type: format === "svg" ? "image/svg+xml" : `image/${format}`
    });

    const decoded = await decodeImage(typedFile);
    try {
      const { width, height } = decoded;
      if (!width || !height || Math.max(width, height) > MAX_DIMENSION || width * height > MAX_PIXELS) {
        throw new Error(t("media.dimensionsTooLarge", { w: width, h: height }));
      }

      // X upload.json tweet_image rejects static images > 5 MB (5,242,880 bytes) with HTTP 400.
      const X_STATIC_MAX_BYTES = 4.6 * 1024 * 1024;
      const isOversizedStatic = format !== "gif" && typedFile.size > X_STATIC_MAX_BYTES;
      const mustRasterize = ["svg", "avif"].includes(format) || (cover && format === "gif") || isOversizedStatic;
      if (!mustRasterize) {
        return { file: typedFile, width, height, animated: format === "gif" };
      }

      const canvas = document.createElement("canvas");
      const maxTargetDim = isOversizedStatic ? 2600 : 4096;
      const scale = Math.min(
        maxTargetDim / Math.max(width, height),
        format === "svg" ? Math.max(1, 1600 / Math.max(width, height)) : 1
      );
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx2d = canvas.getContext("2d");

      if (format === "gif" && typeof ImageDecoder === "function") {
        const decoder = new ImageDecoder({ type: "image/gif", data: await file.arrayBuffer() });
        try {
          const frame = await decoder.decode({ frameIndex: 0 });
          try {
            ctx2d.drawImage(frame.image, 0, 0, canvas.width, canvas.height);
          } finally {
            frame.image.close();
          }
        } finally {
          decoder.close();
        }
      } else {
        ctx2d.drawImage(decoded.drawable, 0, 0, canvas.width, canvas.height);
      }

      let outputFile = await canvasToFile(canvas, `${stem}.png`);
      // If PNG is still above X's 5 MB static image cap, re-encode onto white canvas as high-quality JPEG.
      if (outputFile.size > X_STATIC_MAX_BYTES) {
        const jpgCanvas = document.createElement("canvas");
        jpgCanvas.width = canvas.width;
        jpgCanvas.height = canvas.height;
        const jctx = jpgCanvas.getContext("2d");
        jctx.fillStyle = "#ffffff";
        jctx.fillRect(0, 0, jpgCanvas.width, jpgCanvas.height);
        jctx.drawImage(canvas, 0, 0);
        for (const quality of [0.88, 0.78, 0.68]) {
          const blob = await new Promise((res) => jpgCanvas.toBlob(res, "image/jpeg", quality));
          if (blob && blob.size <= X_STATIC_MAX_BYTES) {
            outputFile = new File([blob], `${stem}.jpg`, { type: "image/jpeg" });
            break;
          }
        }
      }

      return {
        file: outputFile,
        width: canvas.width,
        height: canvas.height,
        animated: false
      };
    } finally {
      decoded.close();
    }
  }

  async function loadImageFile(imgBlock, context = {}) {
    if (context.replacements?.has(imgBlock.href)) {
      return context.replacements.get(imgBlock.href);
    }
    const remote = api.webUrl(imgBlock.href);
    if (!remote) {
      return resolveLocalImage(imgBlock, context);
    }
    const fetched = await request("image", { url: remote.href });
    const rawName = decodeURIComponent(remote.pathname.split("/").pop() || "remote-image").slice(0, 80) || "remote-image";
    const binary = atob(fetched.data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], rawName, { type: fetched.contentType || "application/octet-stream" });
  }

  const wordSegmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
  const graphemeSegmenter = new Intl.Segmenter("zh-CN");

  function wrapCellText(ctx2d, text, maxWidth) {
    return String(text || "")
      .split("\n")
      .flatMap((paragraph) => {
        let line = "";
        const lines = [];
        for (const { segment } of wordSegmenter.segment(paragraph)) {
          const pieces =
            ctx2d.measureText(segment).width <= maxWidth
              ? [segment]
              : [...graphemeSegmenter.segment(segment)].map((g) => g.segment);
          for (const piece of pieces) {
            if (line && ctx2d.measureText(line + piece).width > maxWidth) {
              lines.push(line.trimEnd());
              line = "";
            }
            line += line ? piece : piece.trimStart();
          }
        }
        lines.push(line.trimEnd());
        return lines;
      });
  }

  async function renderTable(tableBlock, tableNumber = 1) {
    const outerPad = 16;
    const innerWidth = 640;
    const totalWidth = innerWidth + outerPad * 2;
    const font = "14px -apple-system, BlinkMacSystemFont, system-ui, sans-serif";
    const lineHeight = 22;
    const cellPadX = 12;
    const cellPadY = 10;
    const maxPageHeight = 1400;
    const colsTotal = tableBlock.rows[0]?.length || 1;
    const files = [];
    const canvas = document.createElement("canvas");
    const ctx2d = canvas.getContext("2d");

    let colCursor = 0;
    while (colCursor < colsTotal) {
      const colIndices = colCursor === 0 ? [] : [0];
      while (colIndices.length < 5 && colCursor < colsTotal) colIndices.push(colCursor++);
      const colWidth = innerWidth / colIndices.length;

      const wrappedRows = tableBlock.rows.map((row, rIdx) => {
        ctx2d.font = rIdx === 0 ? `600 ${font}` : font;
        return colIndices.map((cIdx) => wrapCellText(ctx2d, row[cIdx] || "", colWidth - cellPadX * 2));
      });

      const rowHeightOf = (wRow) => Math.max(1, ...wRow.map((lines) => lines.length)) * lineHeight + cellPadY * 2;
      const headerHeight = rowHeightOf(wrappedRows[0]);
      let currentRows = [wrappedRows[0]];
      let contentHeight = headerHeight;

      const flushPage = async () => {
        const scale = 3;
        const pageH = contentHeight + outerPad * 2;
        canvas.width = totalWidth * scale;
        canvas.height = pageH * scale;
        ctx2d.setTransform(scale, 0, 0, scale, 0, 0);

        ctx2d.fillStyle = "#ffffff";
        ctx2d.fillRect(0, 0, totalWidth, pageH);

        let y = outerPad;
        for (const [rIdx, rLines] of currentRows.entries()) {
          const rH = rowHeightOf(rLines);
          ctx2d.fillStyle = rIdx === 0 ? "#f1f5f9" : rIdx % 2 === 1 ? "#ffffff" : "#f8fafc";
          ctx2d.fillRect(outerPad, y, innerWidth, rH);

          ctx2d.strokeStyle = "#e2e8f0";
          ctx2d.lineWidth = 1;
          ctx2d.beginPath();
          ctx2d.moveTo(outerPad, y + rH);
          ctx2d.lineTo(outerPad + innerWidth, y + rH);
          ctx2d.stroke();

          ctx2d.fillStyle = "#0f172a";
          ctx2d.font = rIdx === 0 ? `600 ${font}` : font;
          ctx2d.textBaseline = "top";

          for (const [cPos, lines] of rLines.entries()) {
            const alignment = tableBlock.align?.[colIndices[cPos]] || "left";
            ctx2d.textAlign = alignment;
            const baseX =
              outerPad +
              cPos * colWidth +
              (alignment === "right" ? colWidth - cellPadX : alignment === "center" ? colWidth / 2 : cellPadX);
            lines.forEach((ln, lIdx) => {
              ctx2d.fillText(ln, baseX, y + cellPadY + lIdx * lineHeight);
            });
          }
          y += rH;
        }

        ctx2d.strokeStyle = "#cbd5e1";
        ctx2d.lineWidth = 1;
        ctx2d.strokeRect(outerPad, outerPad, innerWidth, contentHeight);

        files.push(await canvasToFile(canvas, `table-${tableNumber}-${files.length + 1}.png`));
      };

      for (const bodyRow of wrappedRows.slice(1)) {
        const rH = rowHeightOf(bodyRow);
        if (currentRows.length > 1 && contentHeight + rH > maxPageHeight) {
          await flushPage();
          currentRows = [wrappedRows[0]];
          contentHeight = headerHeight;
        }
        currentRows.push(bodyRow);
        contentHeight += rH;
      }
      await flushPage();
    }
    return files;
  }

  // --- MAIN World Bridge RPC & Concurrent Pre-Upload Pool ---

  const pendingBridgeCalls = new Map();
  const bridgeProgressListeners = new Set();

  function bridgeAvailable() {
    return document.documentElement?.getAttribute("data-xmd-fast-bridge") === "ready";
  }

  function bridgeOrigin() {
    return location.origin && location.origin !== "null" ? location.origin : "*";
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (location.origin !== "null" && event.origin !== location.origin) return;
    const data = event.data;
    if (!data || typeof data !== "object") return;
    if (data[BRIDGE_CHANNEL] === "res" && typeof data.requestId === "string") {
      const pending = pendingBridgeCalls.get(data.requestId);
      if (!pending) return;
      pendingBridgeCalls.delete(data.requestId);
      clearTimeout(pending.timer);
      if (data.ok) pending.resolve(data.result);
      else pending.reject(new Error(data.error || t("media.bridgeFailed")));
    } else if (data[BRIDGE_CHANNEL] === "progress") {
      for (const fn of bridgeProgressListeners) fn(data);
    }
  });

  function onBridgeProgress(listener) {
    bridgeProgressListeners.add(listener);
    return () => bridgeProgressListeners.delete(listener);
  }

  function bridgeCall(action, payload = {}, transfer = [], timeoutMs = 15000) {
    if (!bridgeAvailable()) {
      return Promise.reject(new Error(t("media.bridgeNotReady")));
    }
    const nextPayload =
      payload && typeof payload === "object"
        ? { lang: globalThis.xMdI18n?.getLanguage?.() || "zh-CN", ...payload }
        : payload;
    return new Promise((resolve, reject) => {
      const requestId = crypto.randomUUID();
      const timer = setTimeout(() => {
        pendingBridgeCalls.delete(requestId);
        reject(new Error(t("media.bridgeTimeout", { action })));
      }, timeoutMs);
      pendingBridgeCalls.set(requestId, { resolve, reject, timer });
      window.postMessage({ [BRIDGE_CHANNEL]: "req", requestId, action, payload: nextPayload }, bridgeOrigin(), transfer);
    });
  }

  async function sha256Hex(buffer) {
    const hash = await crypto.subtle.digest("SHA-256", buffer);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function preuploadMediaBatch(imageItems, { concurrency = 4, signal, onProgress, endpoint } = {}) {
    if (!imageItems.length || !bridgeAvailable()) {
      return { uploaded: 0, fallbacks: 0, total: imageItems.length };
    }

    const totalBytes = imageItems.reduce((sum, item) => sum + (item.file?.size || 0), 0) || 1;
    const loadedBySlot = new Map(imageItems.map((item) => [item.slotId, 0]));
    let done = 0;
    let uploaded = 0;
    let fallbacks = 0;
    let processingCount = 0;

    const emit = () => {
      if (!onProgress) return;
      let loadedBytes = 0;
      for (const v of loadedBySlot.values()) loadedBytes += v;
      const percent = Math.min(100, Math.round((loadedBytes / totalBytes) * 100));
      onProgress({
        done,
        total: imageItems.length,
        loadedBytes,
        totalBytes,
        percent,
        processing: processingCount > 0
      });
    };

    const unsubscribe = onBridgeProgress((detail) => {
      if (!detail.slotId || !loadedBySlot.has(detail.slotId)) return;
      loadedBySlot.set(detail.slotId, Math.max(loadedBySlot.get(detail.slotId) || 0, Number(detail.loaded || 0)));
      emit();
    });
    emit();

    let cursor = 0;
    async function worker() {
      while (cursor < imageItems.length) {
        if (signal?.aborted) throw new Error(t("plan.canceled"));
        const item = imageItems[cursor++];
        const uploadId = crypto.randomUUID();
        const onAbort = () => {
          void bridgeCall("abort-upload", { uploadId }).catch(() => {});
        };
        signal?.addEventListener("abort", onAbort, { once: true });

        let markedProcessing = false;
        const unsubProc = onBridgeProgress((detail) => {
          if (detail.uploadId === uploadId && detail.phase === "processing" && !markedProcessing) {
            markedProcessing = true;
            processingCount += 1;
            emit();
          }
        });

        try {
          const bytes = await item.file.arrayBuffer();
          if (signal?.aborted) throw new Error(t("plan.canceled"));
          const sha256 = await sha256Hex(bytes);
          const res = await bridgeCall(
            "upload-media",
            {
              uploadId,
              slotId: item.slotId,
              sha256,
              bytes,
              filename: item.file.name,
              mimeType: item.file.type || "image/png",
              animated: Boolean(item.animated),
              endpoint: endpoint || ""
            },
            [bytes],
            120000
          );
          if (res?.ok && res.mediaId) {
            item.mediaId = String(res.mediaId);
            uploaded += 1;
          } else {
            item.uploadError = res?.reason || t("media.noMediaId");
            fallbacks += 1;
          }
        } catch (error) {
          if (signal?.aborted) throw error;
          item.uploadError = error?.message || t("media.uploadException");
          fallbacks += 1;
        } finally {
          if (markedProcessing) processingCount = Math.max(0, processingCount - 1);
          unsubProc();
          signal?.removeEventListener("abort", onAbort);
          loadedBySlot.set(item.slotId, item.file.size || 0);
          done += 1;
          emit();
        }
      }
    }

    try {
      const workerCount = Math.min(concurrency, imageItems.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    } finally {
      unsubscribe();
    }

    return { uploaded, fallbacks, total: imageItems.length };
  }

  // --- Editorial 5:2 (1500x600) Cover Card Generator ---

  const COVER_THEMES = {
    midnight: {
      bgStops: ["#070b12", "#0f172a", "#09101d"],
      glowA: "rgba(29, 155, 240, 0.22)",
      glowB: "rgba(245, 158, 11, 0.14)",
      grid: "rgba(148, 163, 184, 0.055)",
      cardBorder: "rgba(255, 255, 255, 0.09)",
      cardFill: "rgba(15, 23, 42, 0.42)",
      accent: "#1d9bf0",
      accentAlt: "#f59e0b",
      badgeBg: "rgba(29, 155, 240, 0.14)",
      badgeBorder: "rgba(29, 155, 240, 0.36)",
      badgeText: "#7dd3fc",
      title: "#f8fafc",
      subtitle: "#94a3b8",
      meta: "#64748b"
    },
    ocean: {
      bgStops: ["#090d1f", "#172554", "#0f172a"],
      glowA: "rgba(56, 189, 248, 0.26)",
      glowB: "rgba(129, 140, 248, 0.22)",
      grid: "rgba(186, 230, 253, 0.06)",
      cardBorder: "rgba(186, 230, 253, 0.15)",
      cardFill: "rgba(15, 23, 42, 0.36)",
      accent: "#38bdf8",
      accentAlt: "#818cf8",
      badgeBg: "rgba(56, 189, 248, 0.15)",
      badgeBorder: "rgba(56, 189, 248, 0.38)",
      badgeText: "#bae6fd",
      title: "#ffffff",
      subtitle: "#cbd5e1",
      meta: "#94a3b8"
    },
    paper: {
      bgStops: ["#ffffff", "#f8fafc", "#eef2f7"],
      glowA: "rgba(29, 155, 240, 0.10)",
      glowB: "rgba(99, 102, 241, 0.07)",
      grid: "rgba(15, 23, 42, 0.045)",
      cardBorder: "rgba(15, 23, 42, 0.09)",
      cardFill: "rgba(255, 255, 255, 0.72)",
      accent: "#1d9bf0",
      accentAlt: "#0f172a",
      badgeBg: "rgba(29, 155, 240, 0.10)",
      badgeBorder: "rgba(29, 155, 240, 0.28)",
      badgeText: "#0284c7",
      title: "#0f172a",
      subtitle: "#475569",
      meta: "#64748b"
    }
  };

  function tokenizeCoverText(text) {
    const clean = String(text || "").replace(/\s+/gu, " ").trim();
    if (!clean) return [];
    // Keep Latin/number runs intact while allowing CJK per-character wrapping
    return clean.match(/[A-Za-z0-9_./:@#+-]+|\s+|[^\sA-Za-z0-9_./:@#+-]/gu) || [clean];
  }

  function wrapCanvasLines(ctx, text, maxWidth, maxLines = 3) {
    const tokens = tokenizeCoverText(text);
    if (!tokens.length) return [];
    const lines = [];
    let cur = "";

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!cur && /^\s+$/u.test(tok)) continue;
      const candidate = cur + tok;
      if (ctx.measureText(candidate).width <= maxWidth) {
        cur = candidate;
        continue;
      }
      if (cur) {
        lines.push(cur.trimEnd());
        if (lines.length >= maxLines) {
          let last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(last + "…").width > maxWidth) {
            last = last.slice(0, -1).trimEnd();
          }
          lines[maxLines - 1] = last + "…";
          return lines;
        }
        cur = /^\s+$/u.test(tok) ? "" : tok;
      } else {
        // Single extra-long Latin token: slice by character
        let chunk = "";
        for (const ch of tok) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            if (lines.length >= maxLines) {
              lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…";
              return lines;
            }
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        cur = chunk;
      }
    }
    if (cur.trim()) lines.push(cur.trimEnd());
    return lines;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  async function renderCoverCard({ title = "", subtitle = "", meta = "", badge = "", theme = "midnight" } = {}) {
    const cleanTitle = String(title || "").trim() || t("card.defaultTitle");
    const palette = COVER_THEMES[theme] || COVER_THEMES.midnight;
    const width = 1500;
    const height = 600;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(t("media.noCanvas"));

    // 1. Base gradient background
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, palette.bgStops[0]);
    bgGrad.addColorStop(0.52, palette.bgStops[1]);
    bgGrad.addColorStop(1, palette.bgStops[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Ambient radial light glows
    const glow1 = ctx.createRadialGradient(width * 0.84, height * 0.18, 20, width * 0.84, height * 0.18, 520);
    glow1.addColorStop(0, palette.glowA);
    glow1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, width, height);

    const glow2 = ctx.createRadialGradient(width * 0.14, height * 0.88, 20, width * 0.14, height * 0.88, 460);
    glow2.addColorStop(0, palette.glowB);
    glow2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, width, height);

    // 3. Subtle architectural grid lines
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    const gridStep = 48;
    for (let x = gridStep; x < width; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = gridStep; y < height; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // 4. Inner editorial frame (safe zone for X 5:2 crop box)
    const frameX = 64;
    const frameY = 48;
    const frameW = width - frameX * 2;
    const frameH = height - frameY * 2;
    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 28);
    ctx.fillStyle = palette.cardFill;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Left vertical accent bar inside frame
    const padX = 126;
    const maxTextWidth = width - padX * 2;

    // 5. Measure & auto-scale title typography
    const fontStack = '"PingFang SC", "Hiragino Sans GB", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
    let fontSize = cleanTitle.length <= 16 ? 70 : cleanTitle.length <= 28 ? 60 : 50;
    let titleLines = [];
    for (const candidateSize of [fontSize, 54, 46]) {
      fontSize = candidateSize;
      ctx.font = `800 ${fontSize}px ${fontStack}`;
      titleLines = wrapCanvasLines(ctx, cleanTitle, maxTextWidth, 3);
      if (titleLines.length <= 2 || candidateSize === 46) break;
    }

    const lineHeight = Math.round(fontSize * 1.34);
    const cleanSub = String(subtitle || "").trim();
    ctx.font = `500 26px ${fontStack}`;
    const subLines = cleanSub ? wrapCanvasLines(ctx, cleanSub, maxTextWidth, 2) : [];

    const badgeH = 38;
    const gapAfterBadge = 28;
    const titleBlockH = titleLines.length * lineHeight;
    const subBlockH = subLines.length ? 22 + subLines.length * 36 : 0;
    const accentRuleH = 34;
    const totalContentH = badgeH + gapAfterBadge + titleBlockH + subBlockH + accentRuleH;
    let cursorY = Math.max(106, Math.round((height - totalContentH) / 2));

    // Editorial badge pill
    const badgeLabel = String(badge || "").trim() || t("card.defaultBadge");
    ctx.font = `700 18px ${fontStack}`;
    const badgeW = Math.ceil(ctx.measureText(badgeLabel).width) + 34;
    drawRoundedRect(ctx, padX, cursorY, badgeW, badgeH, 19);
    ctx.fillStyle = palette.badgeBg;
    ctx.fill();
    ctx.strokeStyle = palette.badgeBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = palette.badgeText;
    ctx.textBaseline = "middle";
    ctx.fillText(badgeLabel, padX + 17, cursorY + badgeH / 2 + 1);

    cursorY += badgeH + gapAfterBadge;

    // Title lines
    ctx.font = `800 ${fontSize}px ${fontStack}`;
    ctx.fillStyle = palette.title;
    ctx.textBaseline = "top";
    for (const line of titleLines) {
      ctx.fillText(line, padX, cursorY);
      cursorY += lineHeight;
    }

    // Optional subtitle
    if (subLines.length) {
      cursorY += 16;
      ctx.font = `500 26px ${fontStack}`;
      ctx.fillStyle = palette.subtitle;
      for (const line of subLines) {
        ctx.fillText(line, padX, cursorY);
        cursorY += 36;
      }
    }

    // Bottom accent bar + optional meta
    cursorY += 26;
    const barGrad = ctx.createLinearGradient(padX, cursorY, padX + 132, cursorY);
    barGrad.addColorStop(0, palette.accent);
    barGrad.addColorStop(1, palette.accentAlt);
    drawRoundedRect(ctx, padX, cursorY, 96, 6, 3);
    ctx.fillStyle = barGrad;
    ctx.fill();

    if (meta) {
      ctx.font = `500 21px ${fontStack}`;
      ctx.fillStyle = palette.meta;
      ctx.textBaseline = "middle";
      ctx.fillText(String(meta), padX + 116, cursorY + 3);
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error(t("media.coverPngFailed"));
    return new File([blob], "x-article-cover.png", { type: "image/png", lastModified: Date.now() });
  }

  Object.assign(api, {
    request,
    getVaultStatus,
    bindVaultDirectory,
    requestVaultPermission,
    clearVaultDirectory,
    setFallbackDirectoryFiles,
    extractDroppedSources,
    inspectImage,
    loadImageFile,
    renderTable,
    renderCoverCard,
    bridgeAvailable,
    bridgeCall,
    onBridgeProgress,
    preuploadMediaBatch
  });
})();
