"use strict";

if (typeof importScripts === "function") {
  importScripts("i18n.js");
}

const ARTICLE_PATH_RE = /^\/compose\/articles(?:\/edit\/\d+)?\/?$/u;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const SETTINGS_KEY = "xmd:settings:v2";

const DEFAULT_SETTINGS = {
  language: "auto",           // "auto" | "zh-CN" | "en"
  tableMode: "native",        // "native" | "image"
  coverMode: "frontmatter",   // "frontmatter" | "first-image" | "none"
  autoFormatPaste: true,      // Auto-format Markdown when pasting from clipboard
  autoCropCover: true,        // Auto-confirm X's default cover crop dialog
  inlineCodeBold: true        // Strip backticks and bold inline code spans
};

const t = (key, vars) => (globalThis.xMdI18n ? globalThis.xMdI18n.t(key, vars) : key);

async function syncLanguageFromStorage() {
  const stored = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
  globalThis.xMdI18n?.setLanguage(stored?.language || "auto");
}

function isPrivateIpv4(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(host);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((n) => n > 255)) return true;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isPrivateIpv6(host) {
  const bare = host.replace(/^\[|\]$/gu, "").toLowerCase();
  if (!bare.includes(":")) return false;
  return (
    bare === "::" ||
    bare === "::1" ||
    bare.startsWith("fc") ||
    bare.startsWith("fd") ||
    bare.startsWith("fe80:") ||
    bare.startsWith("::ffff:127.") ||
    bare.startsWith("::ffff:10.") ||
    bare.startsWith("::ffff:192.168.")
  );
}

function assertPublicHttpUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(t("bg.invalidUrl"));
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    !host ||
    host === "localhost" ||
    /\.(?:localhost|local|internal|home|lan)\.?$/iu.test(host) ||
    (!host.includes(".") && !host.includes(":")) ||
    isPrivateIpv4(host) ||
    isPrivateIpv6(host)
  ) {
    throw new Error(t("bg.publicHttpOnly"));
  }
  return parsed;
}

async function downloadRemoteImage(rawUrl) {
  const initialUrl = assertPublicHttpUrl(rawUrl);
  let response;
  try {
    response = await fetch(initialUrl.href, {
      credentials: "omit",
      redirect: "follow",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: AbortSignal.timeout(25000)
    });
  } catch (error) {
    throw new Error(t("bg.downloadFailed", { host: initialUrl.hostname, msg: error.message || t("bg.networkError") }));
  }

  if (response.url) {
    assertPublicHttpUrl(response.url);
  }
  if (!response.ok || !response.body) {
    throw new Error(t("bg.httpError", { host: initialUrl.hostname, status: response.status }));
  }
  const declaredLen = Number(response.headers.get("content-length") || 0);
  if (declaredLen > MAX_IMAGE_BYTES) {
    throw new Error(t("bg.remoteTooLarge", { host: initialUrl.hostname }));
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        throw new Error(t("bg.remoteTooLarge", { host: initialUrl.hostname }));
      }
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < total; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }

  return {
    data: btoa(parts.join("")),
    contentType: response.headers.get("content-type") || "",
    finalUrl: response.url || initialUrl.href
  };
}

async function handleMessage(message) {
  await syncLanguageFromStorage();
  switch (message.action) {
    case "image":
      return downloadRemoteImage(message.url);
    case "settings-get": {
      const stored = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
      return { ...DEFAULT_SETTINGS, ...(stored && typeof stored === "object" ? stored : {}) };
    }
    case "settings-set": {
      const current = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] || {};
      const next = {
        ...DEFAULT_SETTINGS,
        ...current,
        ...(message.settings && typeof message.settings === "object" ? message.settings : {})
      };
      await chrome.storage.local.set({ [SETTINGS_KEY]: next });
      globalThis.xMdI18n?.setLanguage(next.language || "auto");
      return next;
    }
    default:
      throw new Error(t("bg.unknownAction", { action: message.action }));
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.source !== "x-md" || sender.frameId !== 0 || sender.tab?.id === undefined) return false;
  let parsed;
  try {
    parsed = new URL(sender.url || "about:blank");
  } catch {
    return false;
  }
  if (parsed.origin !== "https://x.com" && parsed.origin !== "https://twitter.com") return false;

  handleMessage(message).then(
    (result) => respond({ result }),
    (error) => respond({ error: error?.message || t("bg.handlerError") })
  );
  return true;
});
