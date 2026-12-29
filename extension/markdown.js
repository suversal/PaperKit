(() => {
  "use strict";

  const api = (globalThis.xMd = globalThis.xMd || {});

  const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const NAMED_ENTITIES = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    "#39": "'",
    nbsp: "\u00A0",
    mdash: "—",
    ndash: "–",
    hellip: "…",
    copy: "©",
    reg: "®",
    trade: "™",
    rarr: "→",
    larr: "←",
    middot: "·"
  };

  const LANG_ALIASES = {
    sh: "bash",
    shell: "bash",
    zsh: "bash",
    console: "bash",
    js: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    ts: "typescript",
    mts: "typescript",
    py: "python",
    yml: "yaml",
    md: "markdown",
    rb: "ruby",
    rs: "rust",
    cs: "csharp",
    "c++": "cpp",
    objc: "objectivec",
    dockerfile: "docker",
    plaintext: "text",
    txt: "text"
  };

  const CALLOUT_ICONS = {
    note: "💡",
    tip: "💡",
    hint: "💡",
    important: "📌",
    info: "ℹ️",
    todo: "📝",
    abstract: "📋",
    summary: "📋",
    tldr: "📋",
    success: "✅",
    check: "✅",
    done: "✅",
    question: "❓",
    help: "❓",
    faq: "❓",
    warning: "⚠️",
    caution: "⚠️",
    attention: "⚠️",
    failure: "❌",
    fail: "❌",
    missing: "❌",
    danger: "🚨",
    error: "🚨",
    bug: "🐛",
    example: "🧪",
    quote: "💬",
    cite: "💬"
  };

  function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/gu, (ch) => HTML_ESCAPES[ch]);
  }

  function decodeEntities(text) {
    if (!text || !text.includes("&")) return String(text ?? "");
    return String(text).replace(/&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|([a-zA-Z0-9]+));/gu, (full, dec, hex, named) => {
      if (dec) {
        const cp = Number(dec);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (hex) {
        const cp = parseInt(hex, 16);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      const lower = named?.toLowerCase();
      return lower && Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : full;
    });
  }

  function normalizeLanguage(lang) {
    const raw = String(lang || "").trim().split(/\s+/u)[0].toLowerCase();
    return LANG_ALIASES[raw] || raw;
  }

  function buildCodeFenceMarkdown(code, lang) {
    const normalizedCode = String(code ?? "").replace(/\r\n?/gu, "\n").replace(/\n$/u, "");
    const normalizedLang = normalizeLanguage(lang);
    let maxTicks = 2;
    for (const match of normalizedCode.matchAll(/`{3,}/gu)) {
      if (match[0].length > maxTicks) maxTicks = match[0].length;
    }
    const fence = "`".repeat(maxTicks + 1);
    return `${fence}${normalizedLang}\n${normalizedCode}\n${fence}`;
  }

  function webUrl(value, protocols = ["https:", "http:"]) {
    try {
      const url = new URL(String(value || "").trim());
      return protocols.includes(url.protocol) && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  function parseCoverValue(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return null;
    const wikiMatch = /^!?\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/u.exec(trimmed);
    if (wikiMatch) {
      return { href: wikiMatch[1].trim(), alt: "", wiki: true };
    }
    const mdImgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/u.exec(trimmed);
    if (mdImgMatch) {
      return { href: mdImgMatch[2].trim(), alt: mdImgMatch[1].trim(), wiki: false };
    }
    return { href: trimmed, alt: "", wiki: false };
  }

  function readFrontmatter(source) {
    const match = /^---[ \t]*\n((?:[^\n]*\n)*?)(?:---|\.\.\.)[ \t]*(?:\n|$)/u.exec(source);
    const first = match?.[1]
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("#"));
    if (!first || !/^[^:[\]{}][^:]*:/u.test(first)) {
      return { body: source, title: "", cover: null };
    }

    try {
      const metadata = jsyaml.load(match[1], {
        schema: jsyaml.FAILSAFE_SCHEMA,
        maxDepth: 30,
        maxAliases: 20
      });
      const pick = (...vals) => {
        for (const v of vals) {
          if (typeof v === "string" && v.trim()) return v.trim();
          if (Array.isArray(v) && typeof v[0] === "string" && v[0].trim()) return v[0].trim();
        }
        return "";
      };
      const title = pick(metadata?.title, metadata?.["标题"]).replace(/\s+/gu, " ");
      const subtitle = pick(
        metadata?.subtitle,
        metadata?.description,
        metadata?.summary,
        metadata?.excerpt,
        metadata?.["副标题"],
        metadata?.["摘要"]
      ).replace(/\s+/gu, " ");
      const coverRaw = pick(
        metadata?.cover,
        metadata?.coverImage,
        metadata?.cover_image,
        metadata?.banner,
        metadata?.hero,
        metadata?.heroImage,
        metadata?.hero_image,
        metadata?.featuredImage,
        metadata?.featured_image,
        metadata?.thumbnail,
        metadata?.image,
        metadata?.images,
        metadata?.["封面"],
        metadata?.["封面图"],
        metadata?.["头图"]
      );
      return {
        body: source.slice(match[0].length),
        title,
        subtitle,
        cover: parseCoverValue(coverRaw)
      };
    } catch {
      // If frontmatter YAML is malformed, keep body intact rather than blocking import.
      return { body: source.slice(match[0].length), title: "", subtitle: "", cover: null };
    }
  }

  function extractTweetEmbed(token) {
    if (token.type !== "paragraph" || !Array.isArray(token.tokens)) return null;
    const meaningful = token.tokens.filter((t) => !(t.type === "text" && !t.text.trim()));
    if (meaningful.length !== 1) return null;
    const item = meaningful[0];
    let candidate = "";
    if (item.type === "link" && item.text.trim() === item.href.trim()) {
      candidate = item.href.trim();
    } else if (item.type === "text") {
      candidate = item.text.trim();
    }
    if (!candidate) return null;
    const url = webUrl(candidate);
    if (!url || !["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"].includes(url.hostname.toLowerCase())) {
      return null;
    }
    const pathMatch = /^\/(?:[a-z0-9_]+|i\/web|i)\/status\/(\d+)\/?$/iu.exec(url.pathname);
    if (!pathMatch) return null;
    return {
      kind: "post",
      tweetId: pathMatch[1],
      url: `https://x.com${url.pathname.replace(/\/$/u, "")}`
    };
  }

  function parseHtmlImages(htmlText) {
    const results = [];
    const imgRe = /<img\b([^>]*?)\/?>/giu;
    let match;
    while ((match = imgRe.exec(htmlText)) !== null) {
      const attrs = match[1] || "";
      const srcMatch = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>"']+))/iu.exec(attrs);
      const altMatch = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/iu.exec(attrs);
      const src = decodeEntities(srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || "").trim();
      const alt = decodeEntities(altMatch?.[1] || altMatch?.[2] || altMatch?.[3] || "").trim();
      if (src) results.push({ href: src, alt, index: match.index, rawLength: match[0].length });
    }
    return results;
  }

  function createRunBuffer(blockType = "unstyled", depth = 0) {
    return {
      blockType,
      depth: Math.max(0, Math.min(4, depth)),
      text: "",
      styles: [],
      links: []
    };
  }

  function appendTextToBuffer(buf, str, activeStyles, activeLink) {
    if (!str) return;
    const start = buf.text.length;
    buf.text += str;
    const len = str.length;
    for (const style of activeStyles) {
      const prev = buf.styles.at(-1);
      if (prev && prev.style === style && prev.offset + prev.length === start) {
        prev.length += len;
      } else {
        buf.styles.push({ offset: start, length: len, style });
      }
    }
    if (activeLink) {
      const prevLink = buf.links.at(-1);
      if (prevLink && prevLink.url === activeLink && prevLink.offset + prevLink.length === start) {
        prevLink.length += len;
      } else {
        buf.links.push({ offset: start, length: len, url: activeLink });
      }
    }
  }

  function finalizeTextBuffer(buf) {
    // Trim leading/trailing whitespace while shifting style & link ranges accurately.
    const raw = buf.text;
    let lead = 0;
    while (lead < raw.length && (raw[lead] === "\n" || raw[lead] === "\r" || raw[lead] === " " || raw[lead] === "\t")) {
      lead += 1;
    }
    let tail = raw.length;
    while (tail > lead && (raw[tail - 1] === "\n" || raw[tail - 1] === "\r" || raw[tail - 1] === " " || raw[tail - 1] === "\t")) {
      tail -= 1;
    }
    const text = raw.slice(lead, tail);
    if (!text.trim()) return null;
    const newLen = text.length;
    const styles = [];
    for (const s of buf.styles) {
      const start = Math.max(0, s.offset - lead);
      const end = Math.min(newLen, s.offset + s.length - lead);
      if (end > start) styles.push({ offset: start, length: end - start, style: s.style });
    }
    const links = [];
    for (const l of buf.links) {
      const start = Math.max(0, l.offset - lead);
      const end = Math.min(newLen, l.offset + l.length - lead);
      if (end > start) links.push({ offset: start, length: end - start, url: l.url });
    }
    return {
      kind: "text",
      blockType: buf.blockType,
      depth: buf.depth,
      text,
      styles,
      links
    };
  }

  function inlinePlainText(tokens) {
    if (!Array.isArray(tokens)) return "";
    const parts = [];
    for (const token of tokens) {
      switch (token.type) {
        case "text":
        case "escape":
        case "codespan":
          parts.push(decodeEntities(token.text));
          break;
        case "br":
          parts.push("\n");
          break;
        case "image":
        case "obsidianImage":
          parts.push(token.alt || token.text || "");
          break;
        case "html": {
          const clean = String(token.text || "").replace(/<!--[\s\S]*?-->/gu, "").replace(/<[^>]+>/gu, "");
          if (clean) parts.push(decodeEntities(clean));
          break;
        }
        default:
          if (token.tokens) parts.push(inlinePlainText(token.tokens));
          else if (token.text) parts.push(decodeEntities(token.text));
          break;
      }
    }
    return parts.join("");
  }

  function adaptTableLinks(text, tokens) {
    if (!Array.isArray(tokens)) return text;
    let result = "";
    let cursor = 0;
    for (const token of tokens) {
      const start = text.indexOf(token.raw, cursor);
      if (start < 0) continue;
      result += text.slice(cursor, start);
      const reference = token.type === "link" && token.raw.startsWith("[") && token.raw.endsWith("]");
      const formatted =
        token.type === "link" &&
        token.tokens?.some(({ type }) => ["strong", "em", "del", "codespan"].includes(type));
      if (reference || formatted) {
        const separator = token.raw.lastIndexOf("][");
        const label = formatted
          ? inlinePlainText(token.tokens).replace(/[\\[\]*_~<>`]/gu, "\\$&")
          : token.raw.slice(1, separator > 0 ? separator : -1);
        const url = webUrl(token.href, ["https:", "http:", "mailto:"]);
        if (url) {
          const href = url.href.replace(/[<>]/gu, encodeURIComponent);
          const title = token.title ? ' "' + token.title.replace(/\s+/gu, " ").replace(/[\\"]/gu, "\\$&") + '"' : "";
          result += `[${label}](<${href}>${title})`;
        } else {
          result += label;
        }
      } else {
        result += token.tokens ? adaptTableLinks(token.raw, token.tokens) : token.raw;
      }
      cursor = start + token.raw.length;
    }
    return result + text.slice(cursor);
  }

  function buildTableMarkdown(raw, rows, align) {
    let changed = false;
    const cells = rows.map((row) =>
      row.map(({ text, tokens }) => {
        const expanded = adaptTableLinks(text, tokens);
        changed ||= expanded !== text;
        return expanded.replace(/(?<!\\)\|/gu, "\\|");
      })
    );
    if (!changed) return raw.trimEnd();
    const divider = align.map((side) => ({ left: ":---", center: ":---:", right: "---:" }[side] || "---"));
    const fmtRow = (values) => "| " + values.join(" | ") + " |";
    return [fmtRow(cells[0]), fmtRow(divider), ...cells.slice(1).map(fmtRow)].join("\n");
  }

  function looksLikeMarkdown(text) {
    const source = String(text ?? "").replace(/\r\n?/gu, "\n").trim();
    if (!source) return false;
    // Frontmatter
    if (/^---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$)/u.test(source)) return true;
    // Standalone or inline Markdown / Obsidian image
    if (/!\[[^\n]*?\]\([^\n]+\)|!\[\[[^\n]+\]\]/u.test(source)) return true;
    // ATX headings, fenced code, blockquotes, dividers, GFM tables, Markdown links, or multi-line bold/list formatting
    if (/(?:^|\n)#{1,6}[ \t]+\S/u.test(source)) return true;
    if (/(?:^|\n)[ \t]*(?:`{3,}|~{3,})/u.test(source)) return true;
    if (/(?:^|\n)[ \t]*\|.+\|[ \t]*\n[ \t]*\|[ \t]*:?-{3,}/u.test(source)) return true;
    if (/\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)/u.test(source)) return true;
    if (!source.includes("\n")) return false;
    if (/(?:^|\n)[ \t]*(?:>[ \t]+\S|(?:---|\*\*\*|___)[ \t]*(?:\n|$))/u.test(source)) return true;
    if (/\*\*[^*\n]+\*\*|~~[^~\n]+~~/u.test(source)) return true;
    const listMatches = source.match(/(?:^|\n)[ \t]*(?:[-*+][ \t]+|\d+\.[ \t]+)\S/gu);
    return Boolean(listMatches && listMatches.length >= 2);
  }

  function parseMarkdown(source, filename = "", options = {}) {
    const inlineCodeBold = options?.inlineCodeBold !== false;
    const normalized = String(source ?? "").replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
    const { body, title: frontmatterTitle, subtitle: frontmatterSubtitle = "", cover: frontmatterCover } = readFrontmatter(normalized);
    const notes = [];

    const md = new marked.Marked({
      gfm: true,
      breaks: true,
      extensions: [
        {
          name: "obsidianImage",
          level: "inline",
          start: (src) => src.indexOf("![["),
          tokenizer(src) {
            const match = /^!\[\[([^\]\n]+)\]\]/u.exec(src);
            if (!match) return undefined;
            const [rawTarget, label = ""] = match[1].split("|", 2);
            const href = rawTarget.split("#", 1)[0].trim();
            if (!href) return undefined;
            const cleanAlt = /^\d+(?:x\d+)?$/iu.test(label.trim()) ? "" : label.trim();
            return { type: "obsidianImage", raw: match[0], href, alt: cleanAlt };
          },
          renderer: () => ""
        }
      ]
    });

    const tokens = md.lexer(body);

    // Title resolution:
    // - If there is a single H1 (typical "title at top" doc), treat it as the article title
    //   and remove it from body (unless frontmatter defines a different title).
    // - If there are multiple H1s, they are body section headings (e.g. `# Section 1`, `# Section 2`),
    //   so keep them all in body and fall back to frontmatter title or filename.
    const h1Count = tokens.filter((t) => t.type === "heading" && t.depth === 1).length;
    const firstH1Index = tokens.findIndex((t) => t.type === "heading" && t.depth === 1);
    const firstH1Text = firstH1Index >= 0 ? inlinePlainText(tokens[firstH1Index].tokens).replace(/\s+/gu, " ").trim() : "";
    const fallbackFileTitle = String(filename || "").replace(/\.(?:md|markdown|txt)$/iu, "").trim();
    const useSingleH1AsTitle = h1Count === 1;
    const title = frontmatterTitle || (useSingleH1AsTitle ? firstH1Text : "") || fallbackFileTitle || "";

    if (
      firstH1Index >= 0 &&
      ((useSingleH1AsTitle && !frontmatterTitle) || (frontmatterTitle && frontmatterTitle === firstH1Text))
    ) {
      tokens.splice(firstH1Index, 1);
    }

    // If body still contains H1 headings, map # -> header-two (X Heading) and ##+ -> header-three (X Subheading)
    // so heading hierarchy is preserved instead of flattening # and ## to the same level.
    const hasBodyH1 = tokens.some((t) => t.type === "heading" && t.depth === 1);

    const blocks = [];

    function emitInlineSequence(inlineTokens, blockType, depth = 0, { allowBlockSplit = true, prefixText = "", prefixBoldLen = 0 } = {}) {
      let buf = createRunBuffer(blockType, depth);
      if (prefixText) {
        if (prefixBoldLen > 0) {
          appendTextToBuffer(buf, prefixText.slice(0, prefixBoldLen), new Set(["BOLD"]), null);
          appendTextToBuffer(buf, prefixText.slice(prefixBoldLen), new Set(), null);
        } else {
          appendTextToBuffer(buf, prefixText, new Set(), null);
        }
      }

      const flush = () => {
        const block = finalizeTextBuffer(buf);
        if (block) blocks.push(block);
        buf = createRunBuffer(blockType, depth);
      };

      function walk(list, styles, linkUrl) {
        if (!Array.isArray(list)) return;
        for (const token of list) {
          switch (token.type) {
            case "text":
              if (Array.isArray(token.tokens) && token.tokens.length) {
                walk(token.tokens, styles, linkUrl);
              } else {
                const cleaned = decodeEntities(token.text);
                appendTextToBuffer(buf, cleaned, styles, linkUrl);
              }
              break;
            case "escape":
              appendTextToBuffer(buf, token.text, styles, linkUrl);
              break;
            case "codespan": {
              // X Articles does not support native inline CODE style.
              // By default, strip backticks and apply BOLD for clean visual emphasis;
              // users can toggle back to literal backticks in settings.
              const decoded = decodeEntities(token.text);
              if (inlineCodeBold) {
                const nextStyles = new Set(styles);
                nextStyles.add("BOLD");
                appendTextToBuffer(buf, decoded, nextStyles, linkUrl);
              } else {
                appendTextToBuffer(buf, `\`${decoded}\``, styles, linkUrl);
              }
              break;
            }
            case "strong": {
              const nextStyles = new Set(styles);
              nextStyles.add("BOLD");
              walk(token.tokens, nextStyles, linkUrl);
              break;
            }
            case "em": {
              const nextStyles = new Set(styles);
              nextStyles.add("ITALIC");
              walk(token.tokens, nextStyles, linkUrl);
              break;
            }
            case "del": {
              const nextStyles = new Set(styles);
              nextStyles.add("STRIKETHROUGH");
              walk(token.tokens, nextStyles, linkUrl);
              break;
            }
            case "link": {
              const parsed = webUrl(token.href, ["https:", "http:", "mailto:"]);
              walk(token.tokens, styles, parsed ? parsed.href : linkUrl);
              break;
            }
            case "br":
              appendTextToBuffer(buf, "\n", styles, null);
              break;
            case "checkbox":
              appendTextToBuffer(buf, token.checked ? "☑ " : "☐ ", styles, null);
              break;
            case "image":
            case "obsidianImage": {
              const href = String(token.href || "").trim();
              const alt = String(token.alt ?? token.text ?? "").trim();
              const wiki = token.type === "obsidianImage";
              if (!allowBlockSplit) {
                if (alt) appendTextToBuffer(buf, alt, styles, linkUrl);
              } else if (href) {
                flush();
                blocks.push({ kind: "image", href, alt, wiki });
              }
              break;
            }
            case "html": {
              const rawHtml = String(token.text || "").replace(/<!--[\s\S]*?-->/gu, "");
              if (!rawHtml.trim()) break;
              if (/^<br\s*\/?>$/iu.test(rawHtml.trim())) {
                appendTextToBuffer(buf, "\n", styles, null);
                break;
              }
              const imgs = parseHtmlImages(rawHtml);
              if (imgs.length && allowBlockSplit) {
                for (const img of imgs) {
                  flush();
                  blocks.push({ kind: "image", href: img.href, alt: img.alt, wiki: false });
                }
                const leftover = rawHtml.replace(/<img\b[^>]*?\/?>/giu, "").replace(/<[^>]+>/gu, "").trim();
                if (leftover) appendTextToBuffer(buf, decodeEntities(leftover), styles, linkUrl);
              } else {
                const stripped = rawHtml.replace(/<[^>]+>/gu, "");
                if (stripped.trim()) appendTextToBuffer(buf, decodeEntities(stripped), styles, linkUrl);
              }
              break;
            }
            default:
              if (token.tokens) walk(token.tokens, styles, linkUrl);
              else if (token.text) appendTextToBuffer(buf, decodeEntities(token.text), styles, linkUrl);
              break;
          }
        }
      }

      walk(inlineTokens, new Set(), null);
      flush();
    }

    function walkBlockquote(quoteToken) {
      const inner = quoteToken.tokens || [];
      // Detect Obsidian Callout: > [!NOTE] Optional title
      if (inner.length && inner[0].type === "paragraph" && typeof inner[0].raw === "string") {
        const calloutMatch = /^\[!([a-zA-Z-]+)\][+-]?(?:[ \t]+([^\n]*))?(?:\n([\s\S]*))?$/u.exec(inner[0].raw);
        if (calloutMatch) {
          const kindKey = calloutMatch[1].toLowerCase();
          const icon = CALLOUT_ICONS[kindKey] || "💡";
          const headerLabel = (calloutMatch[2] || "").trim() || calloutMatch[1].toUpperCase();
          const restBody = (calloutMatch[3] || "").trim();
          const headerText = `${icon} ${headerLabel}`;
          blocks.push({
            kind: "text",
            blockType: "blockquote",
            depth: 0,
            text: headerText,
            styles: [{ offset: 0, length: headerText.length, style: "BOLD" }],
            links: []
          });
          if (restBody) {
            const restTokens = md.lexer(restBody);
            for (const rt of restTokens) {
              if (rt.type === "paragraph") emitInlineSequence(rt.tokens, "blockquote", 0);
              else walkBlockTokens([rt], { insideQuote: true });
            }
          }
          walkBlockTokens(inner.slice(1), { insideQuote: true });
          return;
        }
      }
      walkBlockTokens(inner, { insideQuote: true });
    }

    function appendLineToTextBlock(target, addition) {
      if (!addition || addition.kind !== "text" || !addition.text) return;
      const offsetDelta = target.text.length + 1; // +1 for "\n"
      target.text += "\n" + addition.text;
      for (const s of addition.styles || []) {
        target.styles.push({ offset: s.offset + offsetDelta, length: s.length, style: s.style });
      }
      for (const l of addition.links || []) {
        target.links.push({ offset: l.offset + offsetDelta, length: l.length, url: l.url });
      }
    }

    function walkList(listToken, depth = 0) {
      const blockType = listToken.ordered ? "ordered-list-item" : "unordered-list-item";
      const startNum = Number.isInteger(listToken.start) ? listToken.start : 1;
      const items = listToken.items || [];
      for (let itemIdx = 0; itemIdx < items.length; itemIdx += 1) {
        const item = items[itemIdx];
        const indent = depth >= 2 ? "\u00A0\u00A0".repeat(Math.min(depth - 1, 2)) : "";
        let itemMarker = "";
        if (depth > 0) {
          if (item.task) {
            itemMarker = `${indent}${item.checked ? "☑ " : "☐ "}`;
          } else if (listToken.ordered) {
            itemMarker = `${indent}${startNum + itemIdx}. `;
          } else {
            itemMarker = `${indent}${depth === 1 ? "◦ " : "· "}`;
          }
        } else if (item.task) {
          itemMarker = item.checked ? "☑ " : "☐ ";
        }

        let prefixUsed = false;
        for (const sub of item.tokens || []) {
          if (sub.type === "checkbox") continue;
          if (sub.type === "text" || sub.type === "paragraph") {
            const inlineList = Array.isArray(sub.tokens) && sub.tokens.length
              ? sub.tokens
              : [{ type: "text", text: sub.text || "" }];
            const beforeLen = blocks.length;
            const prevBlock = beforeLen > 0 ? blocks[beforeLen - 1] : null;
            const canMergeIntoParent =
              depth > 0 &&
              prevBlock &&
              prevBlock.kind === "text" &&
              (prevBlock.blockType === "unordered-list-item" || prevBlock.blockType === "ordered-list-item");

            // Emit depth: 0 because X Articles GraphQL input rejects depth > 0 on list blocks
            emitInlineSequence(inlineList, blockType, 0, {
              prefixText: prefixUsed ? indent : itemMarker
            });
            prefixUsed = true;

            if (canMergeIntoParent && blocks.length > beforeLen && blocks[beforeLen].kind === "text") {
              const mergedChild = blocks.splice(beforeLen, 1)[0];
              appendLineToTextBlock(prevBlock, mergedChild);
            }
          } else if (sub.type === "list") {
            walkList(sub, depth + 1);
          } else {
            walkBlockTokens([sub], { listDepth: depth });
          }
        }
      }
    }

    function walkBlockTokens(tokenList, context = {}) {
      for (const token of tokenList) {
        switch (token.type) {
          case "space":
            break;
          case "heading": {
            const targetType = hasBodyH1
              ? token.depth <= 1
                ? "header-two"
                : "header-three"
              : token.depth <= 2
                ? "header-two"
                : "header-three";
            emitInlineSequence(token.tokens, targetType, 0, { allowBlockSplit: false });
            break;
          }
          case "paragraph": {
            if (!context.insideQuote) {
              const tweet = extractTweetEmbed(token);
              if (tweet) {
                blocks.push(tweet);
                break;
              }
            }
            emitInlineSequence(token.tokens, context.insideQuote ? "blockquote" : "unstyled", 0);
            break;
          }
          case "blockquote":
            walkBlockquote(token);
            break;
          case "list":
            walkList(token, context.listDepth ?? 0);
            break;
          case "code": {
            const language = normalizeLanguage(token.lang);
            const code = String(token.text ?? "").replace(/\r\n?/gu, "\n").replace(/\n$/u, "");
            blocks.push({
              kind: "code",
              code,
              language,
              markdown: buildCodeFenceMarkdown(code, language)
            });
            break;
          }
          case "table": {
            const allRows = [token.header, ...token.rows];
            const linkPairs = [];
            const rows = allRows.map((row) =>
              row.map((cell) => {
                if (Array.isArray(cell.tokens)) {
                  for (const t of cell.tokens) {
                    if (t.type === "link") {
                      const u = webUrl(t.href, ["https:", "http:", "mailto:"]);
                      if (u) linkPairs.push([u.href, inlinePlainText(t.tokens) || u.href]);
                    }
                  }
                }
                return inlinePlainText(cell.tokens).replace(/\s+/gu, " ").trim();
              })
            );
            const tableMd = buildTableMarkdown(token.raw, allRows, token.align || []);
            blocks.push({
              kind: "table",
              markdown: tableMd,
              rows,
              align: token.align || [],
              links: linkPairs
            });
            break;
          }
          case "hr":
            blocks.push({ kind: "divider" });
            break;
          case "html": {
            const visible = String(token.text || "").replace(/<!--[\s\S]*?-->/gu, "").trim();
            if (!visible) break;
            if (/^<hr\b[^>]*\/?>$/iu.test(visible)) {
              blocks.push({ kind: "divider" });
              break;
            }
            const imgs = parseHtmlImages(visible);
            for (const img of imgs) {
              blocks.push({ kind: "image", href: img.href, alt: img.alt, wiki: false });
            }
            const textOnly = visible
              .replace(/<img\b[^>]*?\/?>/giu, "")
              .replace(/<br\s*\/?>/giu, "\n")
              .replace(/<[^>]+>/gu, "")
              .trim();
            if (textOnly) {
              blocks.push({
                kind: "text",
                blockType: context.insideQuote ? "blockquote" : "unstyled",
                depth: 0,
                text: decodeEntities(textOnly),
                styles: [],
                links: []
              });
            }
            break;
          }
          default:
            if (token.tokens) {
              emitInlineSequence(token.tokens, context.insideQuote ? "blockquote" : "unstyled", 0);
            }
            break;
        }
      }
    }

    walkBlockTokens(tokens);

    if (!blocks.length && !title) {
      throw new Error(globalThis.xMdI18n?.t("md.empty") || "Markdown 内容为空，没有可导入的段落或媒体。");
    }

    const stats = {
      images: blocks.filter((b) => b.kind === "image").length,
      tables: blocks.filter((b) => b.kind === "table").length,
      codes: blocks.filter((b) => b.kind === "code").length,
      posts: blocks.filter((b) => b.kind === "post").length,
      dividers: blocks.filter((b) => b.kind === "divider").length
    };

    // Detect if the very first substantive block (ignoring leading dividers) is a standalone hero banner image
    const firstNonDividerIdx = blocks.findIndex((b) => b.kind !== "divider");
    const leadingHeroImageIndex =
      firstNonDividerIdx >= 0 && blocks[firstNonDividerIdx]?.kind === "image" ? firstNonDividerIdx : -1;

    return {
      title,
      subtitle: frontmatterSubtitle,
      cover: frontmatterCover,
      leadingHeroImageIndex,
      blocks,
      stats,
      notes
    };
  }

  Object.assign(api, {
    parseMarkdown,
    looksLikeMarkdown,
    webUrl,
    escapeHtml,
    normalizeLanguage,
    buildCodeFenceMarkdown
  });
})();
