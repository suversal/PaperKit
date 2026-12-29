(() => {
  "use strict";

  const BRIDGE_CHANNEL = "__xmdFastBridge";
  let bridgeLang = "zh-CN";
  const L = (zh, en) => (bridgeLang === "en" ? en : zh);
  const UPLOAD_ENDPOINT = "https://upload.x.com/i/media/upload.json";
  const CHUNK_BYTES = 2 * 1024 * 1024;
  const MAX_PROBE_EVENTS = 50;
  // Standard public Bearer token used by X responsive-web client before any request is observed.
  const DEFAULT_WEB_BEARER =
    "Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

  const OriginalXHR = globalThis.XMLHttpRequest;
  const originalFetch = globalThis.fetch?.bind(globalThis);
  const xhrOpen = OriginalXHR?.prototype.open;
  const xhrSetHeader = OriginalXHR?.prototype.setRequestHeader;
  const xhrSend = OriginalXHR?.prototype.send;
  const xhrAbort = OriginalXHR?.prototype.abort;

  const observedAuth = {
    authorization: "",
    "x-twitter-auth-type": "OAuth2Session",
    "x-twitter-active-user": "yes",
    "x-twitter-client-language": ""
  };

  const uploadCategories = {
    image: "tweet_image",
    gif: "tweet_gif"
  };

  const ticketsBySlot = new Map();
  const replayingByMediaId = new Map();
  const recentTicketsBySig = new Map();
  const activeUploads = new Map();
  const xhrMeta = new WeakMap();
  const probeUploads = [];
  const probeGraphql = [];

  let armedSlotId = null;
  let lastReplayedSlot = null;
  let inFlightSaves = 0;
  let lastContentSaveAt = 0;
  let lastContentSaveStatus = 0;
  let lastContentSaveBlocks = 0;
  let lastContentSaveError = "";
  let lastContentSaveErrorAt = 0;
  let inFlightCoverSaves = 0;
  let lastCoverSaveAt = 0;
  let lastCoverSaveStatus = 0;
  let lastCoverSaveError = "";
  let lastCoverSaveErrorAt = 0;
  let bypassReplayUntil = 0;
  let expectedMinContentBlocks = 1;
  let fallbackLocalMediaSeq = 0;
  const LAST_PROBE_KEY = "xmd:last-probe-snapshot";
  let lastUpdateContentRequestSample = null;
  let lastUpdateContentResponseSample = null;
  const injectedMediaByEntityKey = new Map();
  const slotMediaByBlockKey = new Map();

  function persistProbeSnapshot() {
    try {
      sessionStorage.setItem(
        LAST_PROBE_KEY,
        JSON.stringify({
          savedAt: new Date().toISOString(),
          lastUpdateContentRequestSample,
          lastUpdateContentResponseSample,
          uploadEvents: probeUploads.slice(-20),
          graphqlOperations: probeGraphql.slice(-20)
        })
      );
    } catch {
      // Ignore storage quota errors.
    }
  }

  let cachedPrimitives = null;

  const isXHost = () => /(?:^|\.)x\.com$/iu.test(location.hostname);
  const targetOrigin = () => (location.origin && location.origin !== "null" ? location.origin : "*");
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function markBridgeReady() {
    if (document.documentElement) {
      document.documentElement.setAttribute("data-xmd-fast-bridge", "ready");
    } else {
      document.addEventListener(
        "DOMContentLoaded",
        () => document.documentElement?.setAttribute("data-xmd-fast-bridge", "ready"),
        { once: true }
      );
    }
  }

  function pushBounded(list, item) {
    list.push(item);
    if (list.length > MAX_PROBE_EVENTS) list.shift();
  }

  function readCsrfToken() {
    const match = /(?:^|;\s*)ct0=([^;]+)/u.exec(document.cookie || "");
    return match ? decodeURIComponent(match[1]) : "";
  }

  function observeHeader(name, value) {
    if (!name || typeof value !== "string" || !value) return;
    const lower = String(name).toLowerCase();
    if (lower === "authorization" && /^Bearer\s+\S+/iu.test(value)) {
      observedAuth.authorization = value;
    } else if (
      lower === "x-twitter-auth-type" ||
      lower === "x-twitter-active-user" ||
      lower === "x-twitter-client-language"
    ) {
      observedAuth[lower] = value;
    }
  }

  function observeHeadersInit(headers) {
    if (!headers) return;
    if (headers instanceof Headers) {
      headers.forEach((v, k) => observeHeader(k, v));
    } else if (Array.isArray(headers)) {
      for (const pair of headers) {
        if (Array.isArray(pair) && pair.length >= 2) observeHeader(pair[0], pair[1]);
      }
    } else if (typeof headers === "object") {
      for (const [k, v] of Object.entries(headers)) observeHeader(k, v);
    }
  }

  function parseUrl(url) {
    try {
      return new URL(String(url), location.href);
    } catch {
      return null;
    }
  }

  function isUploadUrl(parsed) {
    if (!parsed) return false;
    if (/\/i\/media\/upload2?\.json$/u.test(parsed.pathname)) {
      return (
        parsed.hostname === "upload.x.com" ||
        parsed.hostname === "upload.twitter.com" ||
        parsed.hostname === location.hostname
      );
    }
    return false;
  }

  function extractUploadParams(parsedUrl, body) {
    const params = {};
    for (const [k, v] of parsedUrl.searchParams.entries()) params[k] = v;
    if (body instanceof FormData) {
      for (const key of ["command", "media_id", "total_bytes", "media_type", "media_category", "segment_index"]) {
        const val = body.get(key);
        if (typeof val === "string" && !(key in params)) params[key] = val;
      }
    } else if (body instanceof URLSearchParams) {
      for (const [k, v] of body.entries()) {
        if (!(k in params)) params[k] = v;
      }
    } else if (typeof body === "string" && body.length < 4096) {
      if (body.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(body);
          for (const [k, v] of Object.entries(parsed || {})) {
            if ((typeof v === "string" || typeof v === "number") && !(k in params)) params[k] = String(v);
          }
        } catch {
          // Ignore non-JSON body.
        }
      } else {
        const search = new URLSearchParams(body);
        for (const [k, v] of search.entries()) {
          if (!(k in params)) params[k] = v;
        }
      }
    }
    if (params.command) params.command = params.command.toUpperCase();
    return params;
  }

  function matchUploadReplay(parsedUrl, body) {
    if (!isUploadUrl(parsedUrl)) return null;
    if (performance.now() < bypassReplayUntil) return null;
    const params = extractUploadParams(parsedUrl, body);
    const command = params.command || "";
    if (!command) return null;

    const now = Date.now();
    if (command === "INIT") {
      if (params.media_category) {
        if (/gif/iu.test(params.media_type || "") || /gif/iu.test(params.media_category)) {
          uploadCategories.gif = params.media_category;
        } else if (/image/iu.test(params.media_type || "") || /image/iu.test(params.media_category)) {
          uploadCategories.image = params.media_category;
        }
      }

      let candidate = armedSlotId ? ticketsBySlot.get(armedSlotId) : null;
      const totalBytes = Number(params.total_bytes || 0);
      const reqCategory = params.media_category || "";
      const matchesTicket = (t) =>
        Boolean(
          t &&
            t.expiresAt > now &&
            (!totalBytes || totalBytes === t.size) &&
            (!reqCategory || reqCategory === t.mediaCategory)
        );

      if (candidate && !candidate.consumed && matchesTicket(candidate)) {
        candidate.consumed = true;
        armedSlotId = null;
      } else if (!armedSlotId && totalBytes > 0) {
        // If React remounted a MediaBlock and re-requested INIT for an already-bound image,
        // replay the recent session ticket so X does not re-upload over the network.
        const sig = `${totalBytes}:${reqCategory || uploadCategories.image}`;
        const recent = recentTicketsBySig.get(sig);
        candidate = recent && now - recent.lastUsedAt < 300000 && matchesTicket(recent) ? recent : null;
      } else {
        candidate = null;
      }

      if (candidate) {
        candidate.lastUsedAt = now;
        recentTicketsBySig.set(`${candidate.size}:${candidate.mediaCategory}`, candidate);
        replayingByMediaId.set(candidate.mediaId, candidate);
        pushBounded(probeUploads, {
          at: now,
          command,
          replayed: true,
          mediaCategory: candidate.mediaCategory,
          totalBytes: candidate.size
        });
        return {
          command,
          status: candidate.initStatus || 202,
          statusText: "Accepted",
          headers: { "content-type": "application/json;charset=utf-8" },
          body: candidate.initBody
        };
      }

      pushBounded(probeUploads, {
        at: now,
        command,
        replayed: false,
        mediaCategory: reqCategory,
        totalBytes
      });
      return null;
    }

    const mediaId = params.media_id || "";
    const ticket = mediaId ? replayingByMediaId.get(mediaId) : null;
    if (!ticket) return null;

    if (command === "APPEND") {
      return {
        command,
        status: 204,
        statusText: "No Content",
        headers: {},
        body: ""
      };
    }

    if (command === "FINALIZE" || command === "STATUS") {
      lastReplayedSlot = {
        slotId: ticket.slotId,
        mediaId: ticket.mediaId,
        finishedAt: performance.now()
      };
      pushBounded(probeUploads, {
        at: now,
        command,
        replayed: true,
        mediaCategory: ticket.mediaCategory
      });
      return {
        command,
        status: command === "FINALIZE" ? ticket.finalizeStatus || 200 : 200,
        statusText: "OK",
        headers: { "content-type": "application/json;charset=utf-8" },
        body: ticket.finalizeBody
      };
    }

    return null;
  }

  function isArticleSaveOperation(url, method) {
    if (method !== "POST") return "";
    const match = /\/i\/api\/graphql\/[^/]+\/([^/?#]+)/u.exec(url);
    if (!match) return "";
    const op = match[1];
    return /^ArticleEntity(?:Update|DraftCreate)/iu.test(op) ? op : "";
  }

  function isContentSaveOperation(op) {
    return /^ArticleEntityUpdateContent$/iu.test(op || "");
  }

  function isCoverSaveOperation(op) {
    return /^ArticleEntityUpdateCoverMedia$/iu.test(op || "");
  }

  function recordCoverSaveOutcome(status, responseText) {
    lastCoverSaveStatus = status;
    if (status < 200 || status >= 300) {
      lastCoverSaveError = L(`X 封面保存接口返回 HTTP ${status}`, `X cover save returned HTTP ${status}`);
      lastCoverSaveErrorAt = performance.now();
      return;
    }
    if (typeof responseText === "string" && responseText.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(responseText);
        if (Array.isArray(parsed?.errors) && parsed.errors.length > 0) {
          lastCoverSaveError = parsed.errors.map((e) => e?.message || "GraphQL error").join("; ");
          lastCoverSaveErrorAt = performance.now();
          return;
        }
      } catch {
        // Ignore non-JSON body on HTTP 200.
      }
    }
    lastCoverSaveError = "";
    lastCoverSaveAt = performance.now();
  }

  function buildWireMediaData(info, useSnake) {
    if (useSnake) {
      return {
        entity_key: info.entityUuid,
        media_items: [
          {
            local_media_id: info.localMediaId,
            media_category: info.mediaCategory,
            media_id: String(info.mediaId)
          }
        ]
      };
    }
    return {
      entityKey: info.entityUuid,
      mediaItems: [
        {
          localMediaId: info.localMediaId,
          mediaCategory: info.mediaCategory,
          mediaId: String(info.mediaId)
        }
      ]
    };
  }

  function inspectAndEnsureOutgoingContentSave(rawBody) {
    if (typeof rawBody !== "string" || !rawBody.trim().startsWith("{")) {
      return { body: rawBody, blockCount: 0 };
    }
    try {
      const parsed = JSON.parse(rawBody);
      const vars = parsed?.variables;
      if (!vars || typeof vars !== "object") return { body: rawBody, blockCount: 0 };

      const csIsString = typeof vars.content_state === "string";
      const cs = csIsString ? JSON.parse(vars.content_state) : vars.content_state;
      if (!cs || typeof cs !== "object") return { body: rawBody, blockCount: 0 };

      const blocks = Array.isArray(cs.blocks) ? cs.blocks : [];
      const blockCount = blocks.length;
      const isSnakeMap = Array.isArray(cs.entity_map);
      const hasObjectMap = !isSnakeMap && cs.entityMap && typeof cs.entityMap === "object";
      const useSnake =
        isSnakeMap ||
        Boolean(blocks[0] && ("inline_style_ranges" in blocks[0] || "entity_ranges" in blocks[0]));

      let mutated = false;
      let upgradedMediaCount = 0;

      // 1. Upgrade proxy DIVIDER blocks recorded in slotMediaByBlockKey into wire MEDIA entities.
      // Using DIVIDER proxies inside EditorState keeps X's React `allMedia` check unblocked so
      // X's composer immediately fires ArticleEntityUpdateContent without hanging on spinners.
      if (slotMediaByBlockKey.size > 0 && (isSnakeMap || hasObjectMap)) {
        const reservedEntityKeys = new Set();
        let maxNumericEntityKey = -1;

        const registerNumericKey = (k) => {
          const n = Number(k);
          if (Number.isInteger(n) && n > maxNumericEntityKey) maxNumericEntityKey = n;
        };

        if (isSnakeMap) {
          for (const entry of cs.entity_map) registerNumericKey(entry?.key);
        } else if (hasObjectMap) {
          for (const k of Object.keys(cs.entityMap)) registerNumericKey(k);
        }

        for (const blk of blocks) {
          if (!blk || slotMediaByBlockKey.has(blk.key)) continue;
          const ranges = blk.entity_ranges || blk.entityRanges || [];
          for (const r of ranges) {
            if (r?.key !== undefined && r?.key !== null) {
              reservedEntityKeys.add(String(r.key));
            }
          }
        }

        const findEntityByKey = (keyStr) => {
          if (isSnakeMap) {
            const entry = cs.entity_map.find((item) => String(item?.key) === keyStr);
            return entry?.value || null;
          }
          return cs.entityMap[keyStr] ?? null;
        };

        const sampleEntryKeyType = isSnakeMap && cs.entity_map[0] ? typeof cs.entity_map[0].key : "string";

        for (const blk of blocks) {
          const info = blk?.key ? slotMediaByBlockKey.get(blk.key) : null;
          if (!info) continue;
          const ranges = blk.entity_ranges || blk.entityRanges;
          const rangeObj = Array.isArray(ranges) ? ranges[0] : null;
          if (!rangeObj || rangeObj.key === undefined || rangeObj.key === null) continue;

          const origKeyStr = String(rangeObj.key);
          const templateEnt = findEntityByKey(origKeyStr);
          const mutability = templateEnt?.mutability || (useSnake ? "Immutable" : "IMMUTABLE");
          const mediaData = buildWireMediaData(info, useSnake);

          if (templateEnt && !reservedEntityKeys.has(origKeyStr)) {
            reservedEntityKeys.add(origKeyStr);
            templateEnt.type = "MEDIA";
            templateEnt.mutability = mutability;
            templateEnt.data = mediaData;
          } else {
            maxNumericEntityKey += 1;
            const nextKeyNum = maxNumericEntityKey;
            const nextKeyStr = String(nextKeyNum);
            reservedEntityKeys.add(nextKeyStr);
            rangeObj.key = typeof rangeObj.key === "number" ? nextKeyNum : nextKeyStr;
            const newEnt = {
              type: "MEDIA",
              mutability,
              data: mediaData
            };
            if (isSnakeMap) {
              cs.entity_map.push({
                key: sampleEntryKeyType === "number" ? nextKeyNum : nextKeyStr,
                value: newEnt
              });
            } else {
              cs.entityMap[nextKeyStr] = newEnt;
            }
          }

          mutated = true;
          upgradedMediaCount += 1;
        }
      }

      // 2. Fallback: also ensure any pre-existing MEDIA entity matching injectedMediaByEntityKey has media_items
      if (injectedMediaByEntityKey.size > 0) {
        const entities = isSnakeMap
          ? cs.entity_map.map((entry) => entry?.value).filter(Boolean)
          : hasObjectMap
            ? Object.values(cs.entityMap)
            : [];

        for (const ent of entities) {
          if (!ent?.data || typeof ent.data !== "object") continue;
          const proxyUuid = ent.data.xmdSlotUuid || ent.data.xmd_slot_uuid || "";
          if (ent.type === "DIVIDER" && proxyUuid && injectedMediaByEntityKey.has(proxyUuid)) {
            const known = injectedMediaByEntityKey.get(proxyUuid);
            ent.type = "MEDIA";
            ent.data = buildWireMediaData({ ...known, entityUuid: proxyUuid }, useSnake);
            mutated = true;
            upgradedMediaCount += 1;
            continue;
          }
          if (ent.type !== "MEDIA") continue;
          const eKey = ent.data.entity_key || ent.data.entityKey || "";
          const known = eKey ? injectedMediaByEntityKey.get(eKey) : null;
          if (!known) continue;
          if (useSnake && !ent.data.media_items?.[0]?.media_id) {
            ent.data = buildWireMediaData({ ...known, entityUuid: eKey }, true);
            mutated = true;
          } else if (!useSnake && !ent.data.mediaItems?.[0]?.mediaId) {
            ent.data = buildWireMediaData({ ...known, entityUuid: eKey }, false);
            mutated = true;
          }
        }
      }

      // Record sanitized diagnostic sample of outgoing ArticleEntityUpdateContent payload (post-upgrade)
      const sampleEntities = isSnakeMap
        ? cs.entity_map.slice(0, 6)
        : hasObjectMap
          ? Object.entries(cs.entityMap).slice(0, 6)
          : [];
      lastUpdateContentRequestSample = {
        at: new Date().toISOString(),
        variableKeys: Object.keys(vars),
        articleEntityShape:
          vars.article_entity && typeof vars.article_entity === "object"
            ? {
                keys: Object.keys(vars.article_entity),
                sample: JSON.parse(JSON.stringify(vars.article_entity))
              }
            : typeof vars.article_entity === "string"
              ? vars.article_entity
              : typeof vars.article_entity,
        contentStateKeys: Object.keys(cs),
        blockCount,
        upgradedMediaCount,
        entityMapIsArray: isSnakeMap,
        sampleEntities
      };
      persistProbeSnapshot();

      if (!mutated) return { body: rawBody, blockCount };
      if (csIsString) vars.content_state = JSON.stringify(cs);
      return { body: JSON.stringify(parsed), blockCount };
    } catch {
      return { body: rawBody, blockCount: 0 };
    }
  }

  function recordContentSaveOutcome(status, responseText, outgoingBlockCount = 0) {
    lastContentSaveStatus = status;
    if (status < 200 || status >= 300) {
      lastContentSaveError = L(`X 保存接口返回 HTTP ${status}`, `X save returned HTTP ${status}`);
      lastContentSaveErrorAt = performance.now();
      return;
    }
    if (typeof responseText === "string" && responseText.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(responseText);
        lastUpdateContentResponseSample = {
          at: new Date().toISOString(),
          status,
          topKeys: Object.keys(parsed || {}),
          errors: parsed?.errors || null,
          dataKeys: parsed?.data && typeof parsed.data === "object" ? Object.keys(parsed.data) : null,
          preview: responseText.slice(0, 800)
        };
        persistProbeSnapshot();
        if (Array.isArray(parsed?.errors) && parsed.errors.length > 0) {
          lastContentSaveError = parsed.errors.map((e) => e?.message || "GraphQL error").join("; ");
          lastContentSaveErrorAt = performance.now();
          return;
        }
      } catch {
        // Ignore unparseable body when HTTP 200 succeeded.
      }
    }
    // Ignore stale empty-draft saves that carried fewer blocks than our injected article
    if (outgoingBlockCount > 0 && outgoingBlockCount < expectedMinContentBlocks) {
      return;
    }
    lastContentSaveError = "";
    lastContentSaveBlocks = outgoingBlockCount;
    lastContentSaveAt = performance.now();
  }

  function recordGraphqlOperation(url, method, status) {
    const match = /\/i\/api\/graphql\/[^/]+\/([^/?#]+)/u.exec(url);
    if (!match) return;
    const operationName = match[1];
    if (!/article|longform|note/iu.test(operationName)) return;
    pushBounded(probeGraphql, { at: Date.now(), method, operationName, status });
  }

  function installNetworkHooks() {
    if (originalFetch) {
      globalThis.fetch = async function xmdFetch(input, init) {
        const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url || "";
        const method = (init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();
        if (input && typeof input === "object" && "headers" in input) observeHeadersInit(input.headers);
        if (init?.headers) observeHeadersInit(init.headers);

        const parsedUrl = parseUrl(rawUrl);
        if (parsedUrl && isUploadUrl(parsedUrl)) {
          const replay = matchUploadReplay(parsedUrl, init?.body);
          if (replay) {
            await sleep(4);
            const nullBody = replay.status === 204 || replay.status === 205 || replay.status === 304;
            return new Response(nullBody ? null : replay.body, {
              status: replay.status,
              statusText: replay.statusText,
              headers: replay.headers
            });
          }
        }

        const saveOp = parsedUrl && parsedUrl.hostname === location.hostname ? isArticleSaveOperation(rawUrl, method) : "";
        let outgoingBlocks = 0;
        let effectiveInput = input;
        let effectiveInit = init;
        if (isContentSaveOperation(saveOp)) {
          if (typeof init?.body === "string") {
            const checked = inspectAndEnsureOutgoingContentSave(init.body);
            outgoingBlocks = checked.blockCount;
            if (checked.body !== init.body) {
              effectiveInit = { ...init, body: checked.body };
            }
          } else if (typeof Request !== "undefined" && input instanceof Request && !init?.body) {
            const reqText = await input.clone().text().catch(() => "");
            if (reqText) {
              const checked = inspectAndEnsureOutgoingContentSave(reqText);
              outgoingBlocks = checked.blockCount;
              if (checked.body !== reqText) {
                effectiveInput = new Request(input, { body: checked.body });
              }
            }
          }
        }
        if (saveOp) inFlightSaves += 1;
        if (isCoverSaveOperation(saveOp)) inFlightCoverSaves += 1;
        try {
          const response = await originalFetch(effectiveInput, effectiveInit);
          if (parsedUrl && parsedUrl.hostname === location.hostname && rawUrl.includes("/i/api/graphql/")) {
            recordGraphqlOperation(rawUrl, method, response.status);
            if (isContentSaveOperation(saveOp)) {
              const bodyText = await response.clone().text().catch(() => "");
              recordContentSaveOutcome(response.status, bodyText, outgoingBlocks);
            } else if (isCoverSaveOperation(saveOp)) {
              const bodyText = await response.clone().text().catch(() => "");
              recordCoverSaveOutcome(response.status, bodyText);
            }
          }
          return response;
        } finally {
          if (saveOp) inFlightSaves = Math.max(0, inFlightSaves - 1);
          if (isCoverSaveOperation(saveOp)) inFlightCoverSaves = Math.max(0, inFlightCoverSaves - 1);
        }
      };
    }

    if (OriginalXHR && xhrOpen && xhrSend) {
      OriginalXHR.prototype.open = function xmdOpen(method, url, ...rest) {
        xhrMeta.set(this, {
          method: String(method || "GET").toUpperCase(),
          url: String(url || ""),
          aborted: false,
          timer: 0,
          bypass: Boolean(this.__xmdInternalUpload)
        });
        return xhrOpen.call(this, method, url, ...rest);
      };

      if (xhrSetHeader) {
        OriginalXHR.prototype.setRequestHeader = function xmdSetHeader(name, value) {
          const meta = xhrMeta.get(this);
          if (meta && !meta.bypass) observeHeader(name, value);
          return xhrSetHeader.call(this, name, value);
        };
      }

      if (xhrAbort) {
        OriginalXHR.prototype.abort = function xmdAbort(...args) {
          const meta = xhrMeta.get(this);
          if (meta?.timer) {
            clearTimeout(meta.timer);
            meta.timer = 0;
            meta.aborted = true;
            Object.defineProperty(this, "readyState", { configurable: true, get: () => 0 });
            Object.defineProperty(this, "status", { configurable: true, get: () => 0 });
            this.dispatchEvent(new ProgressEvent("abort"));
            this.dispatchEvent(new ProgressEvent("loadend"));
            return undefined;
          }
          return xhrAbort.apply(this, args);
        };
      }

      OriginalXHR.prototype.send = function xmdSend(body) {
        const meta = xhrMeta.get(this);
        if (!meta || meta.bypass) return xhrSend.call(this, body);

        const parsedUrl = parseUrl(meta.url);
        if (parsedUrl && isUploadUrl(parsedUrl)) {
          const replay = matchUploadReplay(parsedUrl, body);
          if (replay) {
            const headerEntries = Object.entries(replay.headers || {});
            const rawHeaders = headerEntries.map(([k, v]) => `${k}: ${v}\r\n`).join("");
            const finalUrl = parsedUrl.href;
            let stateValue = 1;
            let statusValue = 0;
            let statusTextValue = "";
            let textValue = "";

            Object.defineProperty(this, "readyState", { configurable: true, get: () => stateValue });
            Object.defineProperty(this, "status", { configurable: true, get: () => statusValue });
            Object.defineProperty(this, "statusText", { configurable: true, get: () => statusTextValue });
            Object.defineProperty(this, "responseURL", { configurable: true, get: () => finalUrl });
            Object.defineProperty(this, "responseText", {
              configurable: true,
              get: () => {
                if (this.responseType && this.responseType !== "text") {
                  throw new DOMException("InvalidStateError", "InvalidStateError");
                }
                return textValue;
              }
            });
            Object.defineProperty(this, "response", {
              configurable: true,
              get: () => {
                if (this.responseType === "json") {
                  if (!textValue) return null;
                  try {
                    return JSON.parse(textValue);
                  } catch {
                    return null;
                  }
                }
                return textValue;
              }
            });
            this.getAllResponseHeaders = () => rawHeaders;
            this.getResponseHeader = (target) => {
              const lower = String(target || "").toLowerCase();
              const found = headerEntries.find(([k]) => k.toLowerCase() === lower);
              return found ? found[1] : null;
            };

            meta.timer = setTimeout(() => {
              meta.timer = 0;
              if (meta.aborted) return;
              if (replay.command === "APPEND" && this.upload) {
                const byteLen = body instanceof Blob ? body.size : body?.byteLength || 1024;
                this.upload.dispatchEvent(new ProgressEvent("loadstart", { lengthComputable: true, loaded: 0, total: byteLen }));
                this.upload.dispatchEvent(new ProgressEvent("progress", { lengthComputable: true, loaded: byteLen, total: byteLen }));
                this.upload.dispatchEvent(new ProgressEvent("load", { lengthComputable: true, loaded: byteLen, total: byteLen }));
                this.upload.dispatchEvent(new ProgressEvent("loadend", { lengthComputable: true, loaded: byteLen, total: byteLen }));
              }
              statusValue = replay.status;
              statusTextValue = replay.statusText;
              stateValue = 2;
              this.dispatchEvent(new Event("readystatechange"));
              textValue = replay.body || "";
              stateValue = 4;
              this.dispatchEvent(new Event("readystatechange"));
              const respLen = textValue.length;
              this.dispatchEvent(new ProgressEvent("progress", { lengthComputable: true, loaded: respLen, total: respLen }));
              this.dispatchEvent(new ProgressEvent("load", { lengthComputable: true, loaded: respLen, total: respLen }));
              this.dispatchEvent(new ProgressEvent("loadend", { lengthComputable: true, loaded: respLen, total: respLen }));
            }, 4);
            return undefined;
          }
        }

        let outgoingBody = body;
        if (parsedUrl && parsedUrl.hostname === location.hostname && meta.url.includes("/i/api/graphql/")) {
          const saveOp = isArticleSaveOperation(meta.url, meta.method);
          let outgoingBlocks = 0;
          if (isContentSaveOperation(saveOp) && typeof body === "string") {
            const checked = inspectAndEnsureOutgoingContentSave(body);
            outgoingBody = checked.body;
            outgoingBlocks = checked.blockCount;
          }
          if (saveOp) inFlightSaves += 1;
          if (isCoverSaveOperation(saveOp)) inFlightCoverSaves += 1;
          this.addEventListener(
            "loadend",
            () => {
              recordGraphqlOperation(meta.url, meta.method, this.status);
              if (saveOp) {
                inFlightSaves = Math.max(0, inFlightSaves - 1);
                if (isCoverSaveOperation(saveOp)) {
                  inFlightCoverSaves = Math.max(0, inFlightCoverSaves - 1);
                }
                if (isContentSaveOperation(saveOp)) {
                  let respText = "";
                  try {
                    respText = !this.responseType || this.responseType === "text" ? this.responseText || "" : "";
                  } catch {
                    respText = "";
                  }
                  recordContentSaveOutcome(this.status, respText, outgoingBlocks);
                } else if (isCoverSaveOperation(saveOp)) {
                  let respText = "";
                  try {
                    respText = !this.responseType || this.responseType === "text" ? this.responseText || "" : "";
                  } catch {
                    respText = "";
                  }
                  recordCoverSaveOutcome(this.status, respText);
                }
              }
            },
            { once: true }
          );
        }

        return xhrSend.call(this, outgoingBody);
      };
    }
  }

  function sendInternalXhr({ method, url, headers, body, controller, onUploadProgress }) {
    return new Promise((resolve, reject) => {
      if (controller.aborted) {
        reject(new Error(L("导入已取消。", "Import canceled.")));
        return;
      }
      const xhr = new OriginalXHR();
      xhr.__xmdInternalUpload = true;
      xhr.open(method, url, true);
      xhr.withCredentials = true;
      for (const [name, value] of Object.entries(headers)) {
        if (value) xhr.setRequestHeader(name, value);
      }
      if (onUploadProgress && xhr.upload) {
        xhr.upload.addEventListener("progress", (event) => {
          if (event.lengthComputable) onUploadProgress(event.loaded, event.total);
        });
      }
      const onAbort = () => {
        try {
          xhr.abort();
        } catch {
          // Ignore abort errors.
        }
        reject(new Error(L("导入已取消。", "Import canceled.")));
      };
      controller.onAbort.add(onAbort);
      const cleanup = () => controller.onAbort.delete(onAbort);

      xhr.addEventListener("load", () => {
        cleanup();
        resolve({ status: xhr.status, statusText: xhr.statusText, text: xhr.responseText || "" });
      });
      xhr.addEventListener("error", () => {
        cleanup();
        reject(new Error(L("媒体上传网络请求失败", "Media upload network error")));
      });
      xhr.addEventListener("timeout", () => {
        cleanup();
        reject(new Error(L("媒体上传请求超时", "Media upload timed out")));
      });
      xhr.addEventListener("abort", () => {
        cleanup();
        reject(new Error(L("导入已取消。", "Import canceled.")));
      });
      xhr.timeout = 45000;
      xhr.send(body ?? null);
    });
  }

  function abortableSleep(ms, controller) {
    return new Promise((resolve, reject) => {
      if (controller.aborted) {
        reject(new Error(L("导入已取消。", "Import canceled.")));
        return;
      }
      const timer = setTimeout(() => {
        controller.onAbort.delete(onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        controller.onAbort.delete(onAbort);
        reject(new Error(L("导入已取消。", "Import canceled.")));
      };
      controller.onAbort.add(onAbort);
    });
  }

  function buildAuthHeaders(csrfToken) {
    const lang =
      observedAuth["x-twitter-client-language"] ||
      document.documentElement?.lang ||
      navigator.language ||
      "en";
    return {
      authorization: observedAuth.authorization || DEFAULT_WEB_BEARER,
      "x-csrf-token": csrfToken,
      "x-twitter-auth-type": observedAuth["x-twitter-auth-type"] || "OAuth2Session",
      "x-twitter-active-user": observedAuth["x-twitter-active-user"] || "yes",
      "x-twitter-client-language": lang
    };
  }

  function emitProgress(detail) {
    window.postMessage({ [BRIDGE_CHANNEL]: "progress", ...detail }, targetOrigin());
  }

  async function uploadMediaOnce(payload, fileObj, controller) {
    const { uploadId, slotId, sha256, bytes, mimeType, animated, endpoint } = payload;
    const csrfToken = readCsrfToken();
    const baseEndpoint = !isXHost() && endpoint ? endpoint : UPLOAD_ENDPOINT;
    if (isXHost() && !csrfToken) {
      return { ok: false, fallback: true, reason: "missing-csrf" };
    }
    const headers = csrfToken ? buildAuthHeaders(csrfToken) : {};
    const totalBytes = bytes.byteLength;
    const mediaCategory = animated || mimeType === "image/gif" ? uploadCategories.gif : uploadCategories.image;

    const initUrl =
      `${baseEndpoint}?command=INIT&total_bytes=${totalBytes}` +
      `&media_type=${encodeURIComponent(mimeType)}&media_category=${encodeURIComponent(mediaCategory)}`;
    const initRes = await sendInternalXhr({ method: "POST", url: initUrl, headers, controller });
    if (initRes.status < 200 || initRes.status >= 300) {
      const detail = (initRes.text || "").slice(0, 100).trim();
      const err = new Error(`INIT HTTP ${initRes.status}${detail ? `: ${detail}` : ""}`);
      err.transient = initRes.status >= 500 || initRes.status === 429;
      throw err;
    }
    const initJson = JSON.parse(initRes.text);
    const mediaId = String(initJson?.media_id_string || initJson?.media_id || "");
    if (!/^\d+$/u.test(mediaId)) throw new Error(L("INIT 未返回有效 media_id", "INIT did not return a valid media_id"));

    let lastProgressAt = 0;
    const totalSegments = Math.max(1, Math.ceil(totalBytes / CHUNK_BYTES));
    for (let segment = 0; segment < totalSegments; segment += 1) {
      const start = segment * CHUNK_BYTES;
      const end = Math.min(totalBytes, start + CHUNK_BYTES);
      const chunkBlob = fileObj.slice(start, end, mimeType);
      const form = new FormData();
      form.append("media", chunkBlob, "blob");
      const appendUrl = `${baseEndpoint}?command=APPEND&media_id=${encodeURIComponent(mediaId)}&segment_index=${segment}`;
      const appendRes = await sendInternalXhr({
        method: "POST",
        url: appendUrl,
        headers,
        body: form,
        controller,
        onUploadProgress(loaded) {
          const now = performance.now();
          if (now - lastProgressAt >= 60) {
            lastProgressAt = now;
            emitProgress({
              uploadId,
              slotId,
              loaded: Math.min(totalBytes, start + loaded),
              total: totalBytes,
              phase: "uploading"
            });
          }
        }
      });
      if (appendRes.status < 200 || appendRes.status >= 300) {
        const err = new Error(`APPEND HTTP ${appendRes.status}`);
        err.transient = appendRes.status >= 500 || appendRes.status === 429;
        throw err;
      }
      emitProgress({ uploadId, slotId, loaded: end, total: totalBytes, phase: "uploading" });
    }

    const finUrl = `${baseEndpoint}?command=FINALIZE&media_id=${encodeURIComponent(mediaId)}`;
    const finRes = await sendInternalXhr({ method: "POST", url: finUrl, headers, controller });
    if (finRes.status < 200 || finRes.status >= 300) {
      const err = new Error(`FINALIZE HTTP ${finRes.status}`);
      err.transient = finRes.status >= 500 || finRes.status === 429;
      throw err;
    }
    const finalizeJson = JSON.parse(finRes.text);

    let settledJson = finalizeJson;
    let info = finalizeJson?.processing_info;
    const deadline = performance.now() + 60000;
    while (info && (info.state === "pending" || info.state === "in_progress")) {
      if (performance.now() > deadline) throw new Error(L("GIF 媒体处理超时", "GIF media processing timed out"));
      emitProgress({ uploadId, slotId, loaded: totalBytes, total: totalBytes, phase: "processing" });
      const waitMs = Math.min(8000, Math.max(500, Number(info.check_after_secs || 1) * 1000));
      await abortableSleep(waitMs, controller);
      const statusUrl = `${baseEndpoint}?command=STATUS&media_id=${encodeURIComponent(mediaId)}`;
      const statusRes = await sendInternalXhr({ method: "GET", url: statusUrl, headers, controller });
      if (statusRes.status < 200 || statusRes.status >= 300) {
        const err = new Error(`STATUS HTTP ${statusRes.status}`);
        err.transient = statusRes.status >= 500 || statusRes.status === 429;
        throw err;
      }
      const statusJson = JSON.parse(statusRes.text);
      info = statusJson?.processing_info;
      settledJson = { ...finalizeJson, ...statusJson };
    }
    if (info?.state === "failed") {
      throw new Error(info.error?.message || L("X 媒体转码失败", "X media transcoding failed"));
    }
    if (settledJson?.processing_info) {
      settledJson = {
        ...settledJson,
        processing_info: { ...settledJson.processing_info, state: "succeeded", progress_percent: 100 }
      };
    }

    const expiresAfterSecs = Number(initJson.expires_after_secs || settledJson.expires_after_secs || 86400);
    const ticket = {
      slotId,
      sha256: sha256 || "",
      size: totalBytes,
      mimeType,
      animated: Boolean(animated),
      mediaCategory,
      mediaId,
      file: fileObj,
      initStatus: initRes.status || 202,
      initBody: JSON.stringify(initJson),
      finalizeStatus: finRes.status || 200,
      finalizeBody: JSON.stringify(settledJson),
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      expiresAt: Date.now() + Math.max(600, expiresAfterSecs - 600) * 1000,
      consumed: false
    };
    ticketsBySlot.set(slotId, ticket);
    recentTicketsBySig.set(`${totalBytes}:${mediaCategory}`, ticket);
    replayingByMediaId.set(mediaId, ticket);
    pushBounded(probeUploads, {
      at: Date.now(),
      command: "PREUPLOAD_OK",
      replayed: false,
      mediaCategory,
      totalBytes
    });
    return {
      ok: true,
      mediaId,
      slotId,
      size: totalBytes
    };
  }

  async function handleUploadMedia(payload) {
    const filename = payload.filename || (payload.animated ? "image.gif" : "image.png");
    const fileObj = new File([payload.bytes], filename, {
      type: payload.mimeType || "image/png",
      lastModified: Date.now()
    });

    const existing = ticketsBySlot.get(payload.slotId);
    if (existing && !existing.consumed && existing.sha256 && existing.sha256 === payload.sha256 && existing.expiresAt > Date.now()) {
      existing.file = fileObj;
      emitProgress({
        uploadId: payload.uploadId,
        slotId: payload.slotId,
        loaded: existing.size,
        total: existing.size,
        phase: "cached"
      });
      return { ok: true, cached: true, mediaId: existing.mediaId, slotId: payload.slotId };
    }

    const controller = { aborted: false, onAbort: new Set() };
    activeUploads.set(payload.uploadId, controller);
    try {
      const delays = [0, 650, 1500];
      let lastError;
      for (let attempt = 0; attempt < delays.length; attempt += 1) {
        if (delays[attempt] > 0) await abortableSleep(delays[attempt], controller);
        try {
          return await uploadMediaOnce(payload, fileObj, controller);
        } catch (error) {
          if (controller.aborted) throw error;
          lastError = error;
          if (!error.transient) break;
        }
      }
      // Retain fileObj on a fallback slot entry so Phase 2 can still hand the File to handleDroppedFiles!
      ticketsBySlot.set(payload.slotId, {
        slotId: payload.slotId,
        size: payload.bytes.byteLength,
        mimeType: payload.mimeType,
        animated: Boolean(payload.animated),
        mediaCategory: payload.animated ? uploadCategories.gif : uploadCategories.image,
        mediaId: "",
        file: fileObj,
        expiresAt: 0,
        consumed: true
      });
      pushBounded(probeUploads, {
        at: Date.now(),
        command: "PREUPLOAD_FALLBACK",
        reason: lastError?.message || "unknown"
      });
      return { ok: false, fallback: true, reason: lastError?.message || "preupload-failed", slotId: payload.slotId };
    } finally {
      activeUploads.delete(payload.uploadId);
    }
  }

  // --- Draft.js Introspection & One-Shot Full-Article Compiler ---

  function findComposerBody() {
    return (
      document.querySelector('main [data-article-part="body"][contenteditable="true"]') ||
      document.querySelector('main .x-article-editor[contenteditable="true"]') ||
      document.querySelector('main [data-lexical-editor="true"][contenteditable="true"]') ||
      document.querySelector('[data-lexical-editor="true"][contenteditable="true"]') ||
      document.querySelector('main [data-testid="composer"][contenteditable="true"]') ||
      document.querySelector('[data-testid="composer"][contenteditable="true"]') ||
      document.querySelector('main .public-DraftEditor-content[contenteditable="true"]:not([data-testid^="tweetTextarea"])') ||
      document.querySelector('main [contenteditable="true"]:not([data-testid^="tweetTextarea"])')
    );
  }

  function findLexicalEditor() {
    const body = findComposerBody();
    if (!body) return null;
    const editor = body.__lexicalEditor;
    if (
      editor &&
      typeof editor.getEditorState === "function" &&
      typeof editor.parseEditorState === "function" &&
      typeof editor.setEditorState === "function"
    ) {
      return { body, editor };
    }
    return null;
  }

  function findDraftEditor() {
    const body = findComposerBody();
    if (!body) return null;
    const fiberKey = Object.keys(body).find((name) => name.startsWith("__reactFiber$"));
    if (!fiberKey) return null;
    let fiber = body[fiberKey];
    for (let depth = 0; fiber && depth < 40; depth += 1, fiber = fiber.return) {
      const node = fiber.stateNode;
      if (node?._latestEditorState && (typeof node.update === "function" || typeof node.props?.onChange === "function")) {
        return { body, editor: node, fiber };
      }
    }
    return null;
  }

  function commitEditorState(editor, nextState) {
    if (typeof editor.update === "function") {
      editor.update(nextState);
    } else {
      editor._latestEditorState = nextState;
      editor.props?.onChange?.(nextState);
    }
  }

  function isEditorSettled() {
    const found = findDraftEditor();
    if (!found) return false;
    const { editor } = found;
    return !editor._blockSelectEvents && editor._latestEditorState === editor.props?.editorState;
  }

  async function waitForEditorCommit(timeoutMs = 350) {
    const deadline = performance.now() + timeoutMs;
    while (performance.now() < deadline) {
      if (isEditorSettled()) return true;
      await sleep(14);
    }
    return isEditorSettled();
  }

  async function ensureDraftPrimitives(body, editor, { allowLiveCalibration = false } = {}) {
    let state = editor._latestEditorState;
    let content = state.getCurrentContent();
    let blockMap = content.getBlockMap();
    let sampleBlock = blockMap.first();

    if (cachedPrimitives?.sampleChar && typeof cachedPrimitives.sampleChar.getEntity === "function" && cachedPrimitives?.emptyStyleSet) {
      return { ...cachedPrimitives, state, content, blockMap, sampleBlock };
    }

    let sampleChar = null;
    let emptyStyleSet = typeof state.getCurrentInlineStyle === "function" ? state.getCurrentInlineStyle()?.clear?.() : null;
    const styleMap = {
      BOLD: ["BOLD"],
      ITALIC: ["ITALIC"],
      STRIKETHROUGH: ["STRIKETHROUGH"],
      CODE: [] // X Articles GraphQL schema only accepts Bold, Italic, Strikethrough
    };

    const harvestFromContent = ( targetContent ) => {
      if (!targetContent) return null;
      const list = typeof targetContent.getBlocksAsArray === "function"
        ? targetContent.getBlocksAsArray()
        : [...(targetContent.getBlockMap?.()?.values?.() || [])];
      for (const blk of list) {
        const chars = blk?.getCharacterList?.();
        const first = chars && (typeof chars.first === "function" ? chars.first() : chars[0]);
        if (first && typeof first.getEntity === "function") {
          return first;
        }
      }
      return null;
    };

    // 1. Try harvesting CharacterMetadata from any non-empty block already in the draft
    sampleChar = harvestFromContent(content);

    // 2. Pure synchronous Draft.js static factory: ContentState.createFromText("x")
    // Works on 0-char empty drafts in 0.01ms with zero DOM/React side effects!
    if (!sampleChar && typeof content.constructor?.createFromText === "function") {
      try {
        const tempContent = content.constructor.createFromText("x");
        sampleChar = harvestFromContent(tempContent);
      } catch {
        // Ignore and try next strategy.
      }
    }

    // 3. Live paste calibration fallback (only if sampleChar was not obtained from existing blocks or createFromText)
    if (!sampleChar && allowLiveCalibration && typeof editor.props?.handlePastedText === "function") {
      try {
        const res = editor.props.handlePastedText(
          "BISC",
          "<html><body><!--StartFragment--><p><b>B</b><i>I</i><s>S</s><code>C</code></p><!--EndFragment--></body></html>",
          state
        );
        if (res === "handled" || res === true || (res && typeof res.then === "function")) {
          if (res && typeof res.then === "function") await res;
          await waitForEditorCommit(120);
          const calContent = editor._latestEditorState?.getCurrentContent?.();
          const foundChar = harvestFromContent(calContent);
          if (foundChar) sampleChar = foundChar;

          const calBlocks = calContent
            ? typeof calContent.getBlocksAsArray === "function"
              ? calContent.getBlocksAsArray()
              : [...calContent.getBlockMap().values()]
            : [];
          const probeBlk = calBlocks.find((b) => b.getText?.().includes("BISC"));
          if (probeBlk) {
            const txt = probeBlk.getText();
            const cList = probeBlk.getCharacterList();
            const getAt = (idx) => (typeof cList.get === "function" ? cList.get(idx) : cList[idx]);
            const readStyles = (chStr) => {
              const idx = txt.indexOf(chStr);
              if (idx < 0) return null;
              const st = getAt(idx)?.getStyle?.();
              return st ? [...st] : null;
            };
            const bSt = readStyles("B");
            const iSt = readStyles("I");
            const sSt = readStyles("S");
            const cSt = readStyles("C");
            if (bSt?.length) styleMap.BOLD = bSt;
            if (iSt?.length) styleMap.ITALIC = iSt;
            if (sSt?.length) styleMap.STRIKETHROUGH = sSt;
            if (cSt !== null) styleMap.CODE = cSt;
          }
          // Refresh base state references after calibration
          state = editor._latestEditorState;
          content = state.getCurrentContent();
          blockMap = content.getBlockMap();
          sampleBlock = blockMap.first();
        }
      } catch {
        // Ignore calibration errors if createFromText already succeeded.
      }
    }

    // 4. Last-resort DOM execCommand fallback if sampleChar is still missing
    if (!sampleChar) {
      try {
        body.focus({ preventScroll: true });
        document.execCommand?.("insertText", false, "x");
        await waitForEditorCommit(120);
        state = editor._latestEditorState;
        content = state.getCurrentContent();
        blockMap = content.getBlockMap();
        sampleBlock = blockMap.first();
        sampleChar = harvestFromContent(content);
      } catch {
        // Ignore.
      }
    }

    if (!emptyStyleSet && sampleChar && typeof sampleChar.getStyle === "function") {
      emptyStyleSet = sampleChar.getStyle()?.clear?.() || null;
    }

    if (!sampleChar || typeof sampleChar.getEntity !== "function") {
      throw new Error(
        L(
          "无法初始化编辑器字符元数据，请先在草稿正文随意输入一个字符后再试。",
          "Unable to initialize editor metadata. Type any character in the draft body and try again."
        )
      );
    }

    cachedPrimitives = { sampleChar, emptyStyleSet, styleMap };
    return { ...cachedPrimitives, state, content, blockMap, sampleBlock };
  }

  function createCharMetadata(primitives, styleNames, entityKey) {
    const { sampleChar, emptyStyleSet, styleMap } = primitives;
    let styleSet = emptyStyleSet;
    if (styleSet && styleNames?.size) {
      for (const logicalName of styleNames) {
        const mapped = styleMap[logicalName] ?? [logicalName];
        for (const actualName of mapped) {
          styleSet = styleSet.add(actualName);
        }
      }
    }

    const Ctor = sampleChar?.constructor;
    if (Ctor && typeof Ctor.create === "function") {
      const cfg = {};
      if (styleSet) cfg.style = styleSet;
      if (entityKey) cfg.entity = entityKey;
      const created = Ctor.create(Object.keys(cfg).length ? cfg : undefined);
      if (created && typeof created.getEntity === "function") {
        return created;
      }
    }
    if (sampleChar && typeof sampleChar.set === "function") {
      let meta = sampleChar.set("entity", entityKey || null);
      if (styleSet) meta = meta.set("style", styleSet);
      if (meta && typeof meta.getEntity === "function") {
        return meta;
      }
    }
    throw new Error(L("无法构造合法的 Draft.js CharacterMetadata 实例。", "Unable to construct Draft.js CharacterMetadata."));
  }

  function generateUniqueKey(usedKeys) {
    for (let i = 0; i < 60; i += 1) {
      const k = Math.floor(Math.random() * 16777216).toString(32);
      if (k && !usedKeys.has(k)) {
        usedKeys.add(k);
        return k;
      }
    }
    const fallback = "xmd" + Date.now().toString(32) + Math.floor(Math.random() * 1000).toString(32);
    usedKeys.add(fallback);
    return fallback;
  }

  function resolveSupportedBlockType(editor, requested) {
    const renderMap = editor.props?.blockRenderMap;
    if (!renderMap || typeof renderMap.has !== "function") return requested;
    // X Articles Draft.js uses header-one for Heading (标题) and header-two for Subheading (副标题).
    // When blockRenderMap supports header-one, map logical header-two -> header-one and header-three -> header-two.
    if (renderMap.has("header-one")) {
      if (requested === "header-two") return "header-one";
      if (requested === "header-three") return renderMap.has("header-two") ? "header-two" : "header-one";
    }
    if (renderMap.has(requested)) return requested;
    if (requested === "header-three" && renderMap.has("header-two")) return "header-two";
    if (requested === "header-two" && renderMap.has("header-one")) return "header-one";
    return "unstyled";
  }

  function makeDraftBlock(sampleBlock, primitives, { key, type, text, depth = 0, charMetas }) {
    let charList = sampleBlock.getCharacterList().clear();
    for (let i = 0; i < text.length; i += 1) {
      const meta = charMetas ? charMetas[i] : createCharMetadata(primitives, null, null);
      charList = charList.push(meta);
    }
    const patch = {
      key,
      type,
      text,
      characterList: charList,
      depth,
      data: sampleBlock.getData().clear()
    };
    return sampleBlock.merge(patch);
  }

  function wireSiblingPointersIfNeeded(blocksList) {
    if (!blocksList.length || typeof blocksList[0].getPrevSiblingKey !== "function") {
      return blocksList;
    }
    return blocksList.map((blk, idx) =>
      blk.merge({
        prevSibling: idx > 0 ? blocksList[idx - 1].getKey() : null,
        nextSibling: idx + 1 < blocksList.length ? blocksList[idx + 1].getKey() : null
      })
    );
  }

  function pushBlockListToEditor(editor, baseState, nextContent, blocksList, focusKey, focusOffset = 0) {
    const EditorState = baseState.constructor;
    const wired = wireSiblingPointersIfNeeded(blocksList);
    let nextBlockMap = baseState.getCurrentContent().getBlockMap().clear();
    for (const blk of wired) {
      nextBlockMap = nextBlockMap.set(blk.getKey(), blk);
    }
    const selectionAfter = baseState.getSelection().merge({
      anchorKey: focusKey,
      anchorOffset: focusOffset,
      focusKey: focusKey,
      focusOffset: focusOffset,
      isBackward: false,
      hasFocus: true
    });
    const mergedContent = nextContent.merge({
      blockMap: nextBlockMap,
      selectionBefore: baseState.getSelection(),
      selectionAfter
    });
    let nextState = EditorState.push(baseState, mergedContent, "insert-fragment");
    nextState = EditorState.forceSelection(nextState, selectionAfter);
    commitEditorState(editor, nextState);
    return nextState;
  }

  // --- Lexical One-Shot Full-Article Compiler (X Articles 2026+) ---

  const LEXICAL_STYLE_BIT = {
    BOLD: 1,
    ITALIC: 2,
    STRIKETHROUGH: 4,
    UNDERLINE: 8,
    CODE: 16
  };

  function makeLexicalText(text, format = 0) {
    return {
      detail: 0,
      format,
      mode: "normal",
      style: "",
      text,
      type: "text",
      version: 1
    };
  }

  function pushLexicalTextWithBreaks(out, text, format = 0) {
    const parts = String(text ?? "").split("\n");
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) out.push({ type: "linebreak", version: 1 });
      if (parts[i].length > 0) out.push(makeLexicalText(parts[i], format));
    }
  }

  function makeLexicalParagraph(children = []) {
    return {
      children,
      direction: null,
      format: "",
      indent: 0,
      textFormat: 0,
      textStyle: "",
      type: "paragraph",
      version: 1
    };
  }

  function isEmptyLexicalParagraph(node) {
    if (!node || node.type !== "paragraph") return false;
    const children = node.children || [];
    if (!children.length) return true;
    return children.every(
      (c) => c.type === "linebreak" || (c.type === "text" && String(c.text || "").trim() === "")
    );
  }

  function buildLexicalInlineChildren(text, styles, links) {
    const len = text.length;
    if (!len) return [];
    const formats = new Int32Array(len);
    const linkUrls = new Array(len).fill(null);

    for (const s of styles || []) {
      const bit = LEXICAL_STYLE_BIT[s.style] || 0;
      if (!bit) continue;
      const end = Math.min(len, s.offset + s.length);
      for (let i = Math.max(0, s.offset); i < end; i += 1) {
        formats[i] |= bit;
      }
    }
    for (const l of links || []) {
      if (!l.url) continue;
      const end = Math.min(len, l.offset + l.length);
      for (let i = Math.max(0, l.offset); i < end; i += 1) {
        linkUrls[i] = l.url;
      }
    }

    const out = [];
    let i = 0;
    while (i < len) {
      const url = linkUrls[i];
      if (url) {
        const linkChildren = [];
        while (i < len && linkUrls[i] === url) {
          const fmt = formats[i];
          const start = i;
          while (i < len && linkUrls[i] === url && formats[i] === fmt) i += 1;
          pushLexicalTextWithBreaks(linkChildren, text.slice(start, i), fmt);
        }
        if (linkChildren.length) {
          out.push({
            children: linkChildren,
            direction: null,
            format: "",
            indent: 0,
            rel: "noopener noreferrer",
            target: "_blank",
            title: null,
            type: "link",
            version: 1,
            url
          });
        }
      } else {
        const fmt = formats[i];
        const start = i;
        while (i < len && !linkUrls[i] && formats[i] === fmt) i += 1;
        pushLexicalTextWithBreaks(out, text.slice(start, i), fmt);
      }
    }
    return out;
  }

  function compileLexicalNodes(payload, editor) {
    const registeredNodes = editor?._nodes;
    const hasNode = (type) => !registeredNodes || registeredNodes.has(type);
    const compiledNodes = [];
    let imagesBound = 0;
    let activeList = null;

    const flushList = () => {
      if (!activeList) return;
      compiledNodes.push(activeList);
      activeList = null;
    };

    for (const item of payload.blocks || []) {
      if (item.kind === "text") {
        const text = String(item.text || "");
        if (!text) continue;
        const blockType = item.blockType || "unstyled";
        const inlineChildren = buildLexicalInlineChildren(text, item.styles, item.links);

        if (blockType === "unordered-list-item" || blockType === "ordered-list-item") {
          const isOrdered = blockType === "ordered-list-item";
          const listType = isOrdered ? "number" : "bullet";
          if (!activeList || activeList.listType !== listType) {
            flushList();
            activeList = {
              children: [],
              direction: null,
              format: "",
              indent: 0,
              listType,
              start: 1,
              tag: isOrdered ? "ol" : "ul",
              type: "list",
              version: 1
            };
          }
          activeList.children.push({
            children: inlineChildren,
            direction: null,
            format: "",
            indent: 0,
            type: "listitem",
            value: activeList.children.length + 1,
            version: 1
          });
          continue;
        }

        flushList();

        if (blockType === "header-two" || blockType === "header-three") {
          compiledNodes.push({
            children: inlineChildren,
            direction: null,
            format: "",
            indent: 0,
            tag: blockType === "header-three" ? "h3" : "h2",
            type: "heading",
            version: 1
          });
          continue;
        }

        if (blockType === "blockquote") {
          compiledNodes.push({
            children: inlineChildren,
            direction: null,
            format: "",
            indent: 0,
            type: "quote",
            version: 1
          });
          continue;
        }

        compiledNodes.push(makeLexicalParagraph(inlineChildren));
        continue;
      }

      flushList();

      if (item.kind === "divider") {
        if (hasNode("horizontalrule")) {
          compiledNodes.push({ type: "horizontalrule", version: 1 });
        }
        continue;
      }

      if (item.kind === "code") {
        const codeText = String(item.code ?? "");
        if (hasNode("code")) {
          const codeChildren = [];
          pushLexicalTextWithBreaks(codeChildren, codeText, 0);
          compiledNodes.push({
            children: codeChildren,
            direction: null,
            format: "",
            indent: 0,
            language: item.language || null,
            type: "code",
            version: 1
          });
        } else {
          const fallbackChildren = [];
          pushLexicalTextWithBreaks(fallbackChildren, String(item.markdown || codeText), 0);
          compiledNodes.push(makeLexicalParagraph(fallbackChildren));
        }
        continue;
      }

      if (item.kind === "table") {
        const rows = Array.isArray(item.rows) ? item.rows : [];
        if (hasNode("table") && rows.length > 0) {
          compiledNodes.push({
            children: rows.map((row, rowIdx) => ({
              children: (Array.isArray(row) ? row : []).map((cellText) => ({
                backgroundColor: null,
                children: [
                  makeLexicalParagraph(
                    String(cellText || "") ? [makeLexicalText(String(cellText), 0)] : []
                  )
                ],
                colSpan: 1,
                direction: null,
                format: "",
                headerState: rowIdx === 0 ? 1 : 0,
                indent: 0,
                rowSpan: 1,
                type: "tablecell",
                version: 1
              })),
              direction: null,
              format: "",
              indent: 0,
              type: "tablerow",
              version: 1
            })),
            direction: null,
            format: "",
            indent: 0,
            type: "table",
            version: 1
          });
        } else if (item.markdown) {
          const fallbackChildren = [];
          pushLexicalTextWithBreaks(fallbackChildren, String(item.markdown), 0);
          compiledNodes.push(makeLexicalParagraph(fallbackChildren));
        }
        continue;
      }

      if (item.kind === "post" && item.tweetId) {
        if (hasNode("article-embed")) {
          compiledNodes.push({
            type: "article-embed",
            version: 1,
            embed: {
              kind: "tweet",
              tweetId: String(item.tweetId)
            }
          });
        }
        continue;
      }

      if (item.kind === "image-slot" && item.slotId) {
        const ticket = ticketsBySlot.get(item.slotId);
        const mediaId = String(item.mediaId || ticket?.mediaId || "");
        if (mediaId && hasNode("article-embed")) {
          const mediaCategory = item.animated ? "DraftTweetGif" : "DraftTweetImage";
          compiledNodes.push({
            type: "article-embed",
            version: 1,
            embed: {
              kind: "media",
              mediaIds: [mediaId],
              mediaCategories: { [mediaId]: mediaCategory },
              caption: ""
            }
          });
          imagesBound += 1;
          if (ticket) {
            ticket.consumed = true;
            ticket.file = null;
          }
        }
      }
    }

    flushList();
    return { compiledNodes, imagesBound };
  }

  function getLexicalTopLevelKeys(state) {
    const nodeMap = state?._nodeMap;
    const root = nodeMap?.get("root");
    if (!root) return [];
    if (typeof root.getChildrenKeys === "function") {
      try {
        return state.read(() => root.getChildrenKeys());
      } catch {
        // Fall through to internal fields.
      }
    }
    if (Array.isArray(root.__children)) return [...root.__children];
    const keys = [];
    let curKey = root.__first;
    for (let guard = 0; curKey && guard < 10000; guard += 1) {
      keys.push(curKey);
      curKey = nodeMap.get(curKey)?.__next || null;
    }
    return keys;
  }

  function extractLexicalNodeText(node) {
    if (!node || typeof node !== "object") return "";
    if (node.type === "text") return String(node.text || "");
    if (Array.isArray(node.children)) {
      return node.children.map(extractLexicalNodeText).join("");
    }
    return "";
  }

  function resolveLexicalHintIndex(cursorHint, existing) {
    if (!cursorHint || typeof cursorHint !== "object" || !Array.isArray(existing)) return null;
    if (Number.isInteger(cursorHint.atRootOffset) && cursorHint.atRootOffset >= 0) {
      const off = Math.min(cursorHint.atRootOffset, existing.length);
      return {
        index: existing.length > 0 ? Math.min(off, existing.length - 1) : 0,
        atRootOffset: off,
        atBlockStart: false
      };
    }
    if (Number.isInteger(cursorHint.blockIndex) && cursorHint.blockIndex >= 0 && existing.length > 0) {
      let idx = Math.min(cursorHint.blockIndex, existing.length - 1);
      const hintText = String(cursorHint.blockText || "").replace(/\s+/gu, " ").trim();
      if (hintText && cursorHint.totalBlocks !== existing.length) {
        const normExisting = (n) => extractLexicalNodeText(n).replace(/[\u200B\uFEFF]/gu, "").replace(/\s+/gu, " ").trim();
        if (!normExisting(existing[idx]).includes(hintText.slice(0, 40))) {
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let i = 0; i < existing.length; i += 1) {
            const t = normExisting(existing[i]);
            if (t && (t === hintText || t.includes(hintText.slice(0, 40)))) {
              const dist = Math.abs(i - cursorHint.blockIndex);
              if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
              }
            }
          }
          if (bestIdx >= 0) idx = bestIdx;
        }
      }
      return {
        index: idx,
        atRootOffset: -1,
        atBlockStart: Boolean(cursorHint.atBlockStart)
      };
    }
    return null;
  }

  function findLexicalSelectionBlockIndex(editor, body, cursorHint = null, existing = null) {
    const hinted = resolveLexicalHintIndex(cursorHint, existing);
    if (hinted) return hinted;

    const rootEl = (typeof editor.getRootElement === "function" && editor.getRootElement()) || body;
    const state = editor.getEditorState();
    const topKeys = getLexicalTopLevelKeys(state);

    // 1. Prefer live DOM selection inside rootEl when present (always reflects real browser caret)
    try {
      const domSel = window.getSelection?.();
      const rawNode = domSel?.anchorNode;
      if (rawNode && rootEl?.contains(rawNode)) {
        if (rawNode === rootEl) {
          const off = Math.max(0, Math.min(Number(domSel.anchorOffset) || 0, topKeys.length || rootEl.children.length));
          return { index: Math.min(off, Math.max(0, (topKeys.length || rootEl.children.length) - 1)), atRootOffset: off, atBlockStart: false };
        }
        let node = rawNode.nodeType === Node.TEXT_NODE ? rawNode.parentElement : rawNode;
        while (node && node.parentElement && node.parentElement !== rootEl) {
          node = node.parentElement;
        }
        if (node && node.parentElement === rootEl) {
          let idx = -1;
          if (typeof editor.getElementByKey === "function" && topKeys.length) {
            idx = topKeys.findIndex((k) => editor.getElementByKey(k) === node);
          }
          if (idx < 0) {
            idx = Array.prototype.indexOf.call(rootEl.children, node);
          }
          if (idx >= 0) {
            let atBlockStart = false;
            if (domSel.isCollapsed && domSel.rangeCount > 0) {
              try {
                const rangeBefore = document.createRange();
                rangeBefore.selectNodeContents(node);
                rangeBefore.setEnd(rawNode, domSel.anchorOffset);
                atBlockStart = rangeBefore.toString().replace(/[\u200B\uFEFF]/gu, "").length === 0;
              } catch {
                // Ignore range errors.
              }
            }
            return { index: idx, atRootOffset: -1, atBlockStart };
          }
        }
      }
    } catch {
      // Fall through to Lexical internal selection.
    }

    // 2. Fallback to Lexical EditorState selection
    try {
      const nodeMap = state?._nodeMap;
      const sel = state?._selection;
      const anchorKey = sel?.anchor?.key || sel?.focus?.key;
      const isFocused = Boolean(rootEl && (document.activeElement === rootEl || rootEl.contains(document.activeElement)));
      if (anchorKey && nodeMap && topKeys.length) {
        if (anchorKey === "root") {
          const off = Number(sel?.anchor?.offset);
          if (Number.isInteger(off) && off >= 0 && off <= topKeys.length) {
            // Avoid jumping to top (root:0) when editor is not focused and selection merely defaulted to 0
            if (off > 0 || isFocused) {
              return { index: Math.min(off, Math.max(0, topKeys.length - 1)), atRootOffset: off, atBlockStart: false };
            }
          }
        } else {
          const resolveFromNodeMap = () => {
            let cur = nodeMap.get(anchorKey);
            for (let guard = 0; cur && guard < 30; guard += 1) {
              const parentKey = typeof cur.getParent === "function" ? cur.getParent()?.getKey?.() : cur.__parent;
              const curKey = typeof cur.getKey === "function" ? cur.getKey() : cur.__key;
              if (parentKey === "root") {
                const idx = topKeys.indexOf(curKey);
                if (idx >= 0) {
                  const firstChildKey = typeof cur.getFirstChild === "function" ? cur.getFirstChild()?.getKey?.() : cur.__first;
                  const atBlockStart = Number(sel?.anchor?.offset) === 0 && (anchorKey === curKey || firstChildKey === anchorKey);
                  return { index: idx, atRootOffset: -1, atBlockStart };
                }
                break;
              }
              cur = parentKey ? nodeMap.get(parentKey) : null;
            }
            return null;
          };
          const resolved = typeof state.read === "function" ? state.read(resolveFromNodeMap) : resolveFromNodeMap();
          if (resolved) return resolved;
        }
      }
    } catch {
      // Ignore Lexical selection errors.
    }

    return { index: -1, atRootOffset: -1, atBlockStart: false };
  }

  async function injectArticleLexical(found, payload) {
    const { body, editor } = found;
    const mode = payload.mode || "replace";
    if (mode === "replace") {
      slotMediaByBlockKey.clear();
      injectedMediaByEntityKey.clear();
    }

    const { compiledNodes, imagesBound } = compileLexicalNodes(payload, editor);
    if (!compiledNodes.length) {
      return { injected: true, blockCount: 0, imagesBound: 0, imagesExpected: 0, engine: "lexical" };
    }

    let targetNodes;
    let focusBlockIndex = -1;
    if (mode === "append") {
      const currentJson = editor.getEditorState().toJSON();
      const existing = Array.isArray(currentJson?.root?.children) ? [...currentJson.root.children] : [];
      while (existing.length && isEmptyLexicalParagraph(existing.at(-1))) {
        existing.pop();
      }
      targetNodes = [...existing, ...compiledNodes];
      focusBlockIndex = existing.length + compiledNodes.length - 1;
    } else if (mode === "insert") {
      const currentJson = editor.getEditorState().toJSON();
      const existing = Array.isArray(currentJson?.root?.children) ? [...currentJson.root.children] : [];
      const selPos = findLexicalSelectionBlockIndex(editor, body, payload.cursorHint, existing);

      if (selPos.atRootOffset >= 0 && selPos.atRootOffset <= existing.length) {
        const before = existing.slice(0, selPos.atRootOffset);
        const after = existing.slice(selPos.atRootOffset);
        targetNodes = [...before, ...compiledNodes, ...after];
        focusBlockIndex = before.length + compiledNodes.length - 1;
      } else if (selPos.index >= 0 && selPos.index < existing.length) {
        const isEmptyAnchor = isEmptyLexicalParagraph(existing[selPos.index]);
        const insertBefore = isEmptyAnchor || selPos.atBlockStart;
        const before = insertBefore ? existing.slice(0, selPos.index) : existing.slice(0, selPos.index + 1);
        const after = isEmptyAnchor ? existing.slice(selPos.index + 1) : insertBefore ? existing.slice(selPos.index) : existing.slice(selPos.index + 1);
        targetNodes = [...before, ...compiledNodes, ...after];
        focusBlockIndex = before.length + compiledNodes.length - 1;
      } else {
        while (existing.length && isEmptyLexicalParagraph(existing.at(-1))) {
          existing.pop();
        }
        targetNodes = [...existing, ...compiledNodes];
      }
    } else {
      targetNodes = [...compiledNodes];
    }

    if (!isEmptyLexicalParagraph(targetNodes.at(-1))) {
      targetNodes.push(makeLexicalParagraph([]));
    }
    if (focusBlockIndex < 0 || focusBlockIndex >= targetNodes.length) {
      focusBlockIndex = targetNodes.length - 1;
    }

    expectedMinContentBlocks = Math.max(1, targetNodes.length - 1);

    try {
      body.focus({ preventScroll: true });
    } catch {
      // Ignore focus errors.
    }

    const nextJson = {
      root: {
        children: targetNodes,
        direction: null,
        format: "",
        indent: 0,
        type: "root",
        version: 1
      }
    };

    const parsedState = editor.parseEditorState(nextJson);
    editor.setEditorState(parsedState);

    // Ensure Lexical's OnChangePlugin observes a dirty root element so X triggers ArticleEntityUpdateContent
    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      try {
        editor.update(
          () => {
            const root = editor._pendingEditorState?._nodeMap?.get("root");
            if (root && typeof root.getWritable === "function") {
              root.getWritable();
              const target =
                (typeof root.getChildAtIndex === "function" ? root.getChildAtIndex(focusBlockIndex) : null) ||
                (typeof root.getLastChild === "function" ? root.getLastChild() : null);
              if (target && typeof target.selectEnd === "function") {
                try {
                  target.selectEnd();
                } catch {
                  // Ignore selection errors.
                }
              }
            }
          },
          { onUpdate: finish }
        );
      } catch {
        finish();
      }
      setTimeout(finish, 300);
    });

    const finalJson = editor.getEditorState().toJSON();
    const finalCount = Array.isArray(finalJson?.root?.children) ? finalJson.root.children.length : targetNodes.length;
    return {
      injected: true,
      blockCount: finalCount,
      imagesBound,
      imagesExpected: imagesBound,
      engine: "lexical"
    };
  }

  async function injectArticle(payload) {
    if (!payload.blocks?.length) {
      return { injected: true, blockCount: 0, imagesBound: 0 };
    }
    const lexicalFound = findLexicalEditor();
    if (lexicalFound) {
      return injectArticleLexical(lexicalFound, payload);
    }
    const found = findDraftEditor();
    if (!found) throw new Error(L("未检测到 X 文章编辑器，请确认已打开草稿编辑页。", "X Article editor not detected. Open a draft editor page."));
    const { body, editor } = found;
    await waitForEditorCommit(250);

    const mode = payload.mode || "replace";
    if (mode === "replace") {
      slotMediaByBlockKey.clear();
      injectedMediaByEntityKey.clear();
    }
    const primitives = await ensureDraftPrimitives(body, editor, {
      allowLiveCalibration: mode === "replace"
    });
    const initialState = editor._latestEditorState;
    let nextContent = initialState.getCurrentContent();
    const existingBlocks =
      typeof nextContent.getBlocksAsArray === "function"
        ? nextContent.getBlocksAsArray()
        : [...nextContent.getBlockMap().values()];
    const sampleBlock = existingBlocks[0];
    if (!sampleBlock || typeof sampleBlock.merge !== "function") {
      throw new Error(L("不支持当前 X 编辑器状态结构。", "Unsupported X editor state structure."));
    }

    const usedKeys = new Set(existingBlocks.map((b) => b.getKey()));
    const compiledBlocks = [];
    const imageSlotSpecs = [];

    for (const item of payload.blocks || []) {
      const key = generateUniqueKey(usedKeys);

      if (item.kind === "text") {
        const text = String(item.text || "");
        if (!text) continue;
        const blockType = resolveSupportedBlockType(editor, item.blockType || "unstyled");
        const styleSets = Array.from({ length: text.length }, () => new Set());
        const entityKeys = Array.from({ length: text.length }, () => null);

        for (const s of item.styles || []) {
          const end = Math.min(text.length, s.offset + s.length);
          for (let i = Math.max(0, s.offset); i < end; i += 1) {
            styleSets[i].add(s.style);
          }
        }
        for (const l of item.links || []) {
          if (!l.url) continue;
          nextContent = nextContent.createEntity("LINK", "MUTABLE", { href: l.url, url: l.url });
          const linkEntityKey = nextContent.getLastCreatedEntityKey();
          const end = Math.min(text.length, l.offset + l.length);
          for (let i = Math.max(0, l.offset); i < end; i += 1) {
            entityKeys[i] = linkEntityKey;
          }
        }

        // Pool CharacterMetadata instances for identical (styleKey, entityKey) combinations within the block
        const metaCache = new Map();
        const charMetas = new Array(text.length);
        for (let i = 0; i < text.length; i += 1) {
          const st = styleSets[i];
          const ek = entityKeys[i];
          const cacheKey = `${st.size ? [...st].join(",") : ""}|${ek || ""}`;
          let meta = metaCache.get(cacheKey);
          if (!meta) {
            meta = createCharMetadata(primitives, st.size ? st : null, ek);
            metaCache.set(cacheKey, meta);
          }
          charMetas[i] = meta;
        }

        compiledBlocks.push(
          makeDraftBlock(sampleBlock, primitives, {
            key,
            type: blockType,
            text,
            depth: Number(item.depth || 0),
            charMetas
          })
        );
        continue;
      }

      if (item.kind === "divider") {
        nextContent = nextContent.createEntity("DIVIDER", "IMMUTABLE", {});
        const ek = nextContent.getLastCreatedEntityKey();
        compiledBlocks.push(
          makeDraftBlock(sampleBlock, primitives, {
            key,
            type: "atomic",
            text: " ",
            depth: 0,
            charMetas: [createCharMetadata(primitives, null, ek)]
          })
        );
        continue;
      }

      if (item.kind === "code" || item.kind === "table") {
        nextContent = nextContent.createEntity("MARKDOWN", "MUTABLE", {
          markdown: String(item.markdown || "")
        });
        const ek = nextContent.getLastCreatedEntityKey();
        compiledBlocks.push(
          makeDraftBlock(sampleBlock, primitives, {
            key,
            type: "atomic",
            text: " ",
            depth: 0,
            charMetas: [createCharMetadata(primitives, null, ek)]
          })
        );
        continue;
      }

      if (item.kind === "post" && item.tweetId) {
        nextContent = nextContent.createEntity("TWEET", "IMMUTABLE", {
          tweetId: String(item.tweetId)
        });
        const ek = nextContent.getLastCreatedEntityKey();
        compiledBlocks.push(
          makeDraftBlock(sampleBlock, primitives, {
            key,
            type: "atomic",
            text: " ",
            depth: 0,
            charMetas: [createCharMetadata(primitives, null, ek)]
          })
        );
        continue;
      }

      if (item.kind === "image-slot" && item.slotId) {
        const ticket = ticketsBySlot.get(item.slotId);
        const mediaId = String(item.mediaId || ticket?.mediaId || "");
        if (mediaId) {
          const mediaCategory = item.animated ? "DraftTweetGif" : "DraftTweetImage";
          const localMediaId = (fallbackLocalMediaSeq += 1);
          const mediaEntityUuid = crypto.randomUUID();
          const mediaInfo = {
            localMediaId,
            mediaCategory,
            mediaId,
            entityUuid: mediaEntityUuid
          };
          slotMediaByBlockKey.set(key, mediaInfo);
          injectedMediaByEntityKey.set(mediaEntityUuid, mediaInfo);
          // Inject as an atomic DIVIDER proxy inside EditorState so X's composer never pauses
          // ArticleEntityUpdateContent waiting for missing React `allMedia` entries; our wire
          // interceptor upgrades each proxy block in-place to MEDIA on outgoing save.
          nextContent = nextContent.createEntity("DIVIDER", "IMMUTABLE", {
            xmdSlotUuid: mediaEntityUuid
          });
          const ek = nextContent.getLastCreatedEntityKey();
          compiledBlocks.push(
            makeDraftBlock(sampleBlock, primitives, {
              key,
              type: "atomic",
              text: " ",
              depth: 0,
              charMetas: [createCharMetadata(primitives, null, ek)]
            })
          );
          imageSlotSpecs.push({ slotKey: key, slotId: item.slotId, mediaId });
          if (ticket) {
            ticket.consumed = true;
            ticket.file = null;
          }
        }
      }
    }

    if (!compiledBlocks.length) {
      return { injected: true, blockCount: 0, imagesBound: 0 };
    }

    // Assemble final block sequence depending on replace vs insert vs append mode
    let targetBlocks;
    let focusBlockKey = "";
    if (mode === "append") {
      const trimmedExisting = [...existingBlocks];
      while (
        trimmedExisting.length &&
        trimmedExisting.at(-1).getType() === "unstyled" &&
        trimmedExisting.at(-1).getText() === ""
      ) {
        trimmedExisting.pop();
      }
      targetBlocks = [...trimmedExisting, ...compiledBlocks];
    } else if (mode === "insert") {
      const hint = payload.cursorHint;
      let idx = -1;
      let atBlockStart = false;
      if (hint && typeof hint === "object") {
        if (hint.blockKey) {
          idx = existingBlocks.findIndex((b) => b.getKey() === hint.blockKey);
        }
        if (idx < 0 && Number.isInteger(hint.blockIndex) && hint.blockIndex >= 0 && hint.blockIndex < existingBlocks.length) {
          idx = hint.blockIndex;
        }
        atBlockStart = Boolean(hint.atBlockStart);
      }
      if (idx < 0) {
        const sel = initialState.getSelection();
        const anchorKey = sel.getAnchorKey();
        idx = existingBlocks.findIndex((b) => b.getKey() === anchorKey);
        if (idx >= 0 && sel.getAnchorOffset() === 0 && sel.isCollapsed()) {
          atBlockStart = true;
        }
      }
      if (idx >= 0) {
        const anchorBlock = existingBlocks[idx];
        const isEmptyAnchor = anchorBlock.getType() === "unstyled" && anchorBlock.getText() === "";
        const insertBefore = isEmptyAnchor || atBlockStart;
        const before = insertBefore ? existingBlocks.slice(0, idx) : existingBlocks.slice(0, idx + 1);
        const after = isEmptyAnchor ? existingBlocks.slice(idx + 1) : insertBefore ? existingBlocks.slice(idx) : existingBlocks.slice(idx + 1);
        targetBlocks = [...before, ...compiledBlocks, ...after];
        focusBlockKey = compiledBlocks.at(-1)?.getKey?.() || "";
      } else {
        const trimmedExisting = [...existingBlocks];
        while (
          trimmedExisting.length &&
          trimmedExisting.at(-1).getType() === "unstyled" &&
          trimmedExisting.at(-1).getText() === ""
        ) {
          trimmedExisting.pop();
        }
        targetBlocks = [...trimmedExisting, ...compiledBlocks];
      }
    } else {
      targetBlocks = [...compiledBlocks];
    }

    // Always ensure a trailing empty unstyled block so cursor can rest at end of article
    const lastBlk = targetBlocks.at(-1);
    if (!lastBlk || lastBlk.getType() !== "unstyled" || lastBlk.getText() !== "") {
      const tailKey = generateUniqueKey(usedKeys);
      targetBlocks.push(
        makeDraftBlock(sampleBlock, primitives, {
          key: tailKey,
          type: "unstyled",
          text: "",
          depth: 0,
          charMetas: []
        })
      );
    }

    expectedMinContentBlocks = Math.max(1, targetBlocks.length - 1);
    const finalFocusKey = focusBlockKey || targetBlocks.at(-1).getKey();
    try {
      body.focus({ preventScroll: true });
    } catch {
      // Ignore focus errors.
    }
    pushBlockListToEditor(editor, initialState, nextContent, targetBlocks, finalFocusKey, 0);
    await waitForEditorCommit(450);

    const finalContent = editor._latestEditorState.getCurrentContent();
    const finalCount = finalContent.getBlockMap().size;
    return {
      injected: true,
      blockCount: finalCount,
      imagesBound: imageSlotSpecs.length,
      imagesExpected: imageSlotSpecs.length
    };
  }

  async function waitForAutoSave({ sinceOffsetMs = 0, timeoutMs = 15000 } = {}) {
    const startedWait = performance.now();
    const threshold = startedWait - sinceOffsetMs;
    const deadline = startedWait + timeoutMs;
    let nudged = false;
    while (performance.now() < deadline) {
      if (lastContentSaveErrorAt >= threshold && lastContentSaveError) {
        return { saved: false, error: lastContentSaveError };
      }
      if (inFlightSaves === 0 && lastContentSaveAt >= threshold && lastContentSaveStatus >= 200 && lastContentSaveStatus < 300) {
        await sleep(120);
        if (inFlightSaves === 0) {
          return { saved: true };
        }
      }
      if (!nudged && performance.now() - startedWait > 4200 && inFlightSaves === 0 && lastContentSaveAt < threshold) {
        nudged = true;
        try {
          const found = findLexicalEditor() || findDraftEditor();
          if (found?.body) {
            found.body.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
          }
        } catch {
          // Ignore nudge errors.
        }
      }
      await sleep(80);
    }
    return { saved: false, inFlightSaves };
  }

  async function waitForCoverSave({ sinceOffsetMs = 0, timeoutMs = 15000 } = {}) {
    const startedWait = performance.now();
    const threshold = startedWait - sinceOffsetMs;
    const deadline = startedWait + timeoutMs;
    while (performance.now() < deadline) {
      if (lastCoverSaveErrorAt >= threshold && lastCoverSaveError) {
        return { saved: false, error: lastCoverSaveError };
      }
      if (inFlightCoverSaves === 0 && lastCoverSaveAt >= threshold && lastCoverSaveStatus >= 200 && lastCoverSaveStatus < 300) {
        return { saved: true };
      }
      await sleep(80);
    }
    return { saved: false, inFlightCoverSaves };
  }

  function getEditorSummary() {
    const lexicalFound = findLexicalEditor();
    if (lexicalFound) {
      try {
        const json = lexicalFound.editor.getEditorState().toJSON();
        const children = Array.isArray(json?.root?.children) ? json.root.children : [];
        const substantive = children.filter((node) => !isEmptyLexicalParagraph(node));
        let hasSelectionAll = false;
        if (substantive.length > 0) {
          const domSel = window.getSelection?.();
          if (
            domSel &&
            !domSel.isCollapsed &&
            lexicalFound.body?.contains(domSel.anchorNode) &&
            lexicalFound.body?.contains(domSel.focusNode)
          ) {
            const selLen = String(domSel.toString() || "").replace(/\s+/gu, "").length;
            const bodyLen = String(lexicalFound.body.innerText || lexicalFound.body.textContent || "").replace(/\s+/gu, "").length;
            if (bodyLen > 0 && selLen >= bodyLen) {
              hasSelectionAll = true;
            }
          }
        }
        return {
          mounted: true,
          settled: true,
          isEmpty: substantive.length === 0,
          blockCount: substantive.length,
          hasSelectionAll,
          engine: "lexical"
        };
      } catch {
        return { mounted: true, settled: true, isEmpty: true, blockCount: 0, hasSelectionAll: false, engine: "lexical" };
      }
    }
    const found = findDraftEditor();
    if (!found) return { mounted: false, isEmpty: true, blockCount: 0, hasSelectionAll: false };
    const state = found.editor._latestEditorState;
    const content = state.getCurrentContent();
    const blocks =
      typeof content.getBlocksAsArray === "function"
        ? content.getBlocksAsArray()
        : [...content.getBlockMap().values()];
    const substantive = blocks.filter((b) => !(b.getType() === "unstyled" && b.getText().trim() === ""));
    const sel = state.getSelection();
    const firstBlk = blocks[0];
    const lastBlk = blocks.at(-1);
    const hasSelectionAll = Boolean(
      substantive.length > 0 &&
        !sel.isCollapsed() &&
        sel.getStartKey() === firstBlk?.getKey() &&
        sel.getStartOffset() === 0 &&
        sel.getEndKey() === lastBlk?.getKey() &&
        sel.getEndOffset() === lastBlk?.getText().length
    );
    return {
      mounted: true,
      settled: isEditorSettled(),
      isEmpty: substantive.length === 0,
      blockCount: substantive.length,
      hasSelectionAll
    };
  }

  function buildProbeReport() {
    const summary = getEditorSummary();
    let atomicRendererSample = null;
    const found = findDraftEditor();
    if (found?.editor && typeof found.editor.props?.blockRendererFn === "function") {
      try {
        const content = found.editor._latestEditorState?.getCurrentContent?.();
        const blocks = content?.getBlocksAsArray ? content.getBlocksAsArray() : [];
        const atomic = blocks.find((b) => b.getType?.() === "atomic");
        if (atomic) {
          const r = found.editor.props.blockRendererFn(atomic);
          if (r) {
            atomicRendererSample = {
              editable: r.editable,
              componentName: r.component?.displayName || r.component?.name || typeof r.component,
              propKeys: Object.keys(r.props || {})
            };
          }
        }
      } catch {
        // Ignore introspection error.
      }
    }
    let previousSessionProbe = null;
    try {
      const rawPrev = sessionStorage.getItem(LAST_PROBE_KEY);
      if (rawPrev) previousSessionProbe = JSON.parse(rawPrev);
    } catch {
      // Ignore.
    }
    return {
      capturedAt: new Date().toISOString(),
      route: location.pathname,
      authContextReady: {
        hasCsrfCookie: Boolean(readCsrfToken()),
        hasObservedBearer: Boolean(observedAuth.authorization)
      },
      uploadCategories: { ...uploadCategories },
      editor: summary,
      atomicRendererSample,
      lastContentSaveError,
      lastUpdateContentRequestSample: lastUpdateContentRequestSample || previousSessionProbe?.lastUpdateContentRequestSample || null,
      lastUpdateContentResponseSample: lastUpdateContentResponseSample || previousSessionProbe?.lastUpdateContentResponseSample || null,
      uploadEvents: probeUploads.length ? probeUploads : previousSessionProbe?.uploadEvents || [],
      graphqlOperations: probeGraphql.length ? probeGraphql : previousSessionProbe?.graphqlOperations || []
    };
  }

  async function dispatchAction(action, payload = {}) {
    switch (action) {
      case "ping":
        return {
          ready: true,
          hasCsrf: Boolean(readCsrfToken()),
          ...getEditorSummary()
        };
      case "editor-summary":
        return getEditorSummary();
      case "upload-media":
        return handleUploadMedia(payload);
      case "abort-upload": {
        const ctrl = activeUploads.get(payload.uploadId);
        if (ctrl) {
          ctrl.aborted = true;
          for (const fn of [...ctrl.onAbort]) fn();
        }
        return { aborted: Boolean(ctrl) };
      }
      case "clear-tickets":
        ticketsBySlot.clear();
        replayingByMediaId.clear();
        armedSlotId = null;
        return { cleared: true };
      case "inject-article":
        return injectArticle(payload);
      case "bypass-upload-replay":
        bypassReplayUntil = performance.now() + Math.max(0, Number(payload.durationMs || 8000));
        return { ok: true };
      case "wait-autosave":
        return waitForAutoSave(payload);
      case "wait-cover-save":
        return waitForCoverSave(payload);
      case "probe-report":
        return buildProbeReport();
      default:
        throw new Error(`Unknown fast-bridge action: ${action}`);
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (location.origin !== "null" && event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data[BRIDGE_CHANNEL] !== "req" || typeof data.requestId !== "string") return;
    const { requestId, action, payload } = data;
    if (payload && typeof payload === "object" && (payload.lang === "en" || payload.lang === "zh-CN")) {
      bridgeLang = payload.lang;
    }
    Promise.resolve()
      .then(() => dispatchAction(action, payload))
      .then(
        (result) => window.postMessage({ [BRIDGE_CHANNEL]: "res", requestId, ok: true, result }, targetOrigin()),
        (error) =>
          window.postMessage(
            {
              [BRIDGE_CHANNEL]: "res",
              requestId,
              ok: false,
              error: error?.message || "fast-bridge error"
            },
            targetOrigin()
          )
      );
  });

  installNetworkHooks();
  markBridgeReady();
})();
