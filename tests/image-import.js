(function () {
  "use strict";

  function assert(condition, message) {
    if (!condition) {
      throw new Error("Assertion failed: " + message);
    }
  }

  // --- Immutable.js & Draft.js Faithful In-Memory Model ---

  class ImmSet {
    constructor(items = []) {
      this._items = [...new Set(items)];
    }
    clear() {
      return new ImmSet([]);
    }
    add(val) {
      return new ImmSet([...this._items, val]);
    }
    has(val) {
      return this._items.includes(val);
    }
    get size() {
      return this._items.length;
    }
    [Symbol.iterator]() {
      return this._items[Symbol.iterator]();
    }
    forEach(fn) {
      this._items.forEach(fn);
    }
  }

  class ImmList {
    constructor(items = []) {
      this._items = [...items];
    }
    clear() {
      return new ImmList([]);
    }
    push(val) {
      return new ImmList([...this._items, val]);
    }
    first() {
      return this._items[0];
    }
    get(idx) {
      return this._items[idx];
    }
    get size() {
      return this._items.length;
    }
    [Symbol.iterator]() {
      return this._items[Symbol.iterator]();
    }
  }

  class ImmMap {
    constructor(entries = []) {
      this._map = new Map(entries);
    }
    clear() {
      return new ImmMap([]);
    }
    set(k, v) {
      const next = new Map(this._map);
      next.set(k, v);
      return new ImmMap(next);
    }
    has(k) {
      return this._map.has(k);
    }
    get(k) {
      return this._map.get(k);
    }
    first() {
      return this._map.values().next().value;
    }
    last() {
      let val;
      for (const v of this._map.values()) val = v;
      return val;
    }
    keys() {
      return this._map.keys();
    }
    values() {
      return this._map.values();
    }
    entries() {
      return this._map.entries();
    }
    get size() {
      return this._map.size;
    }
    toJS() {
      const obj = {};
      for (const [k, v] of this._map.entries()) obj[k] = v;
      return obj;
    }
  }

  class MockCharMeta {
    constructor(style = new ImmSet(), entity = null) {
      this._style = style;
      this._entity = entity;
    }
    static create(cfg) {
      return new MockCharMeta(cfg?.style || new ImmSet(), cfg?.entity || null);
    }
    getStyle() {
      return this._style;
    }
    getEntity() {
      return this._entity;
    }
    set(field, val) {
      if (field === "style") return new MockCharMeta(val, this._entity);
      if (field === "entity") return new MockCharMeta(this._style, val);
      return this;
    }
  }

  class MockContentBlock {
    constructor({ key, type = "unstyled", text = "", characterList = new ImmList(), depth = 0, data = new ImmMap() }) {
      this._key = key;
      this._type = type;
      this._text = text;
      this._chars = characterList;
      this._depth = depth;
      this._data = data;
    }
    getKey() {
      return this._key;
    }
    getType() {
      return this._type;
    }
    getText() {
      return this._text;
    }
    getCharacterList() {
      return this._chars;
    }
    getDepth() {
      return this._depth;
    }
    getData() {
      return this._data;
    }
    getLength() {
      return this._text.length;
    }
    getEntityAt(offset) {
      return this._chars.get(offset)?.getEntity() || null;
    }
    merge(patch) {
      return new MockContentBlock({
        key: patch.key ?? this._key,
        type: patch.type ?? this._type,
        text: patch.text ?? this._text,
        characterList: patch.characterList ?? this._chars,
        depth: patch.depth ?? this._depth,
        data: patch.data ?? this._data
      });
    }
  }

  class MockSelection {
    constructor(props = {}) {
      this._p = {
        anchorKey: "init0",
        anchorOffset: 0,
        focusKey: "init0",
        focusOffset: 0,
        isBackward: false,
        hasFocus: false,
        ...props
      };
    }
    getAnchorKey() {
      return this._p.anchorKey;
    }
    getAnchorOffset() {
      return this._p.anchorOffset;
    }
    getFocusKey() {
      return this._p.focusKey;
    }
    getFocusOffset() {
      return this._p.focusOffset;
    }
    getStartKey() {
      return this._p.isBackward ? this._p.focusKey : this._p.anchorKey;
    }
    getStartOffset() {
      return this._p.isBackward ? this._p.focusOffset : this._p.anchorOffset;
    }
    getEndKey() {
      return this._p.isBackward ? this._p.anchorKey : this._p.focusKey;
    }
    getEndOffset() {
      return this._p.isBackward ? this._p.anchorOffset : this._p.focusOffset;
    }
    isCollapsed() {
      return this._p.anchorKey === this._p.focusKey && this._p.anchorOffset === this._p.focusOffset;
    }
    getHasFocus() {
      return Boolean(this._p.hasFocus);
    }
    merge(patch) {
      return new MockSelection({ ...this._p, ...patch });
    }
  }

  class MockContentState {
    constructor(blockMap, entities = new Map(), lastEntityKey = null, selectionBefore = null, selectionAfter = null) {
      this._blockMap = blockMap;
      this._entities = new Map(entities);
      this._lastEntityKey = lastEntityKey;
      this._selBefore = selectionBefore;
      this._selAfter = selectionAfter;
    }
    getBlockMap() {
      return this._blockMap;
    }
    getBlocksAsArray() {
      return [...this._blockMap.values()];
    }
    getFirstBlock() {
      return this._blockMap.first();
    }
    getLastBlock() {
      return this._blockMap.last();
    }
    getBlockForKey(k) {
      return this._blockMap.get(k);
    }
    createEntity(type, mutability, data) {
      const nextMap = new Map(this._entities);
      const key = String(nextMap.size + 1);
      nextMap.set(key, {
        getType: () => type,
        getMutability: () => mutability,
        getData: () => data
      });
      return new MockContentState(this._blockMap, nextMap, key, this._selBefore, this._selAfter);
    }
    getLastCreatedEntityKey() {
      return this._lastEntityKey;
    }
    getEntity(key) {
      return this._entities.get(key);
    }
    mergeEntityData(key, patch) {
      const nextMap = new Map(this._entities);
      const cur = nextMap.get(key);
      if (cur) {
        const merged = { ...cur.getData(), ...patch };
        nextMap.set(key, {
          getType: cur.getType,
          getMutability: cur.getMutability,
          getData: () => merged
        });
      }
      return new MockContentState(this._blockMap, nextMap, this._lastEntityKey, this._selBefore, this._selAfter);
    }
    static createFromText(text) {
      const s = String(text || "");
      let chars = new ImmList();
      for (let i = 0; i < s.length; i += 1) {
        chars = chars.push(MockCharMeta.create());
      }
      const blk = new MockContentBlock({ key: "txt0", type: "unstyled", text: s, characterList: chars });
      return new MockContentState(new ImmMap([["txt0", blk]]));
    }
    merge(patch) {
      return new MockContentState(
        patch.blockMap ?? this._blockMap,
        this._entities,
        this._lastEntityKey,
        patch.selectionBefore ?? this._selBefore,
        patch.selectionAfter ?? this._selAfter
      );
    }
  }

  class MockEditorState {
    constructor(content, selection) {
      this._content = content;
      this._selection = selection;
    }
    getCurrentContent() {
      return this._content;
    }
    getSelection() {
      return this._selection;
    }
    getCurrentInlineStyle() {
      return new ImmSet();
    }
    static push(state, nextContent) {
      // Strictly emulate Draft.js BlockTree.generate calling t.getEntity() & t.getStyle() on every character!
      for (const blk of nextContent.getBlocksAsArray()) {
        const list = blk.getCharacterList();
        assert(list.size === blk.getText().length, `CharacterList length (${list.size}) must match text length (${blk.getText().length})`);
        for (const ch of list) {
          if (typeof ch?.getEntity !== "function" || typeof ch?.getStyle !== "function") {
            throw new TypeError("t.getEntity is not a function");
          }
          ch.getEntity();
          ch.getStyle();
        }
      }
      return new MockEditorState(nextContent, nextContent._selAfter || state.getSelection());
    }
    static forceSelection(state, sel) {
      return new MockEditorState(state.getCurrentContent(), sel);
    }
  }

  function createEmptyMockEditorState() {
    const initBlk = new MockContentBlock({ key: "init0", type: "unstyled", text: "" });
    const map = new ImmMap([["init0", initBlk]]);
    return new MockEditorState(new MockContentState(map), new MockSelection({ anchorKey: "init0", focusKey: "init0" }));
  }

  // --- Test Runner Supporting Both Node CLI & Browser ---

  async function runAllTests(env) {
    const { xMd, fsFixtureText, backgroundTestHook } = env;
    const report = [];

    // Test 1: Markdown AST Parser on Mixed Fixture + Edge Cases
    {
      const mixed = xMd.parseMarkdown(fsFixtureText, "混排验收.md");
      assert(mixed.title === "X MD 混排验收", "YAML title parsed & H1 deduplicated");
      assert(mixed.cover?.href === "media/cover.png", "YAML cover parsed");
      assert(mixed.stats.images === 5, "5 body images parsed (including inline split & Obsidian WikiLink)");
      assert(mixed.stats.tables === 2, "2 GFM tables parsed");
      assert(mixed.stats.codes === 1, "1 fenced code block parsed");
      assert(mixed.stats.dividers === 1, "1 divider parsed");
      assert(mixed.stats.posts === 1, "1 standalone tweet URL parsed");

      // Emoji UTF-16 offset precision + Callouts + Nested Lists + Nested Backticks + HTML <img>
      const trickyMd = [
        "---",
        'cover: "[[vault-cover.png]]"',
        "---",
        "# 🚀 标题含 Emoji",
        "",
        "前置 🚀 **加粗** 与 [链接](https://x.com/explore) 结尾。",
        "",
        "> [!WARNING] 安全提醒",
        "> 请勿泄露密钥",
        "",
        "- [x] 已完成主项",
        "  - 二级子项",
        '    - 三级子项 <img src="assets/inline.png" alt="内嵌图">',
        "",
        "````markdown",
        "```js",
        "console.log(1);",
        "```",
        "````"
      ].join("\n");

      const tricky = xMd.parseMarkdown(trickyMd, "tricky.md");
      assert(tricky.title === "🚀 标题含 Emoji", "Emoji H1 title extracted");
      assert(tricky.cover?.href === "vault-cover.png" && tricky.cover.wiki === true, "Obsidian YAML cover parsed");

      const emojiPara = tricky.blocks[0];
      assert(emojiPara.kind === "text", "First paragraph is text");
      const boldSlice = emojiPara.text.slice(emojiPara.styles[0].offset, emojiPara.styles[0].offset + emojiPara.styles[0].length);
      assert(boldSlice === "加粗", `UTF-16 style offset after surrogate pair emoji matches '加粗' (got '${boldSlice}')`);
      const linkSlice = emojiPara.text.slice(emojiPara.links[0].offset, emojiPara.links[0].offset + emojiPara.links[0].length);
      assert(linkSlice === "链接", `UTF-16 link offset after surrogate pair emoji matches '链接' (got '${linkSlice}')`);

      const calloutHeader = tricky.blocks[1];
      assert(calloutHeader.blockType === "blockquote" && calloutHeader.text === "⚠️ 安全提醒", "Obsidian Callout converted");

      const listItems = tricky.blocks.filter((b) => b.blockType === "unordered-list-item");
      assert(listItems.every((b) => b.depth === 0), "All list items flattened to depth 0 for X GraphQL compatibility");
      assert(listItems.length === 1, `Nested sub-items merged into parent list block (got ${listItems.length})`);
      assert(
        listItems[0].text === "☑ 已完成主项\n◦ 二级子项\n\u00A0\u00A0· 三级子项",
        `Nested list merged with linebreaks and clean ◦ / · markers (got ${JSON.stringify(listItems[0].text)})`
      );
      assert(tricky.blocks.some((b) => b.kind === "image" && b.href === "assets/inline.png"), "HTML <img> parsed as image block");

      // Verify nested list items with bold + links preserve exact UTF-16 offsets when merged into parent
      const nestedLinkMd = [
        "- 🌐 **苏码玩家个人博客** — 归档",
        "  - 网站：[suversal.com](https://suversal.com)",
        "  - 开源：[github.com/suversal](https://github.com/suversal)"
      ].join("\n");
      const nestedParsed = xMd.parseMarkdown(nestedLinkMd, "nested.md");
      assert(nestedParsed.blocks.length === 1, "Parent + 2 sub-items merged into 1 unordered-list-item block");
      const mergedItem = nestedParsed.blocks[0];
      assert(!mergedItem.text.includes("↳"), "No ↳ arrow prefix in nested list");
      const boldText = mergedItem.text.slice(mergedItem.styles[0].offset, mergedItem.styles[0].offset + mergedItem.styles[0].length);
      assert(boldText === "苏码玩家个人博客", `Parent bold offset intact (got '${boldText}')`);
      const link1 = mergedItem.text.slice(mergedItem.links[0].offset, mergedItem.links[0].offset + mergedItem.links[0].length);
      const link2 = mergedItem.text.slice(mergedItem.links[1].offset, mergedItem.links[1].offset + mergedItem.links[1].length);
      assert(link1 === "suversal.com" && link2 === "github.com/suversal", `Merged sub-item link offsets intact (got '${link1}', '${link2}')`);

      // Verify single soft line breaks inside paragraphs (Obsidian / GFM breaks style) are preserved as \n
      const softBreakMd = "**[买 VPS 别只看价格](https://suversal.com/vps)**\n从回程线路到机房避坑，买 VPS 前对照看一遍少交学费";
      const softBreakParsed = xMd.parseMarkdown(softBreakMd, "softbreak.md");
      assert(
        softBreakParsed.blocks.length === 1 && softBreakParsed.blocks[0].text === "买 VPS 别只看价格\n从回程线路到机房避坑，买 VPS 前对照看一遍少交学费",
        `Single newline preserved inside paragraph (got ${JSON.stringify(softBreakParsed.blocks[0]?.text)})`
      );
      const sbLink = softBreakParsed.blocks[0].links[0];
      assert(
        softBreakParsed.blocks[0].text.slice(sbLink.offset, sbLink.offset + sbLink.length) === "买 VPS 别只看价格",
        "Link offset before single newline stays exact"
      );

      // Verify multi-H1 document keeps all # headings as header-two, maps ## to header-three, and uses filename as title
      const multiH1Md = [
        "# 关于我",
        "",
        "正文介绍。",
        "",
        "# 🌐 网络、软路由与服务器",
        "",
        "## 家庭网络与随身软路由",
        "",
        "- 条目一"
      ].join("\n");
      const multiH1 = xMd.parseMarkdown(multiH1Md, "全部保姆级教程索引.md");
      assert(multiH1.title === "全部保姆级教程索引", `Multi-H1 doc uses filename as title (got '${multiH1.title}')`);
      assert(
        multiH1.blocks[0].blockType === "header-two" && multiH1.blocks[0].text === "关于我",
        "First # section heading preserved in body as header-two"
      );
      assert(
        multiH1.blocks[2].blockType === "header-two" && multiH1.blocks[2].text === "🌐 网络、软路由与服务器",
        "Second # section heading mapped to header-two"
      );
      assert(
        multiH1.blocks[3].blockType === "header-three" && multiH1.blocks[3].text === "家庭网络与随身软路由",
        "## subheading mapped to header-three when body uses # for top-level headings"
      );

      const nestedFence = tricky.blocks.find((b) => b.kind === "code");
      assert(nestedFence.markdown.startsWith("````markdown\n```js"), "Dynamic 4-backtick code fence prevents nested fence breakage");

      assert(xMd.looksLikeMarkdown("# Title\n\nBody") === true, "looksLikeMarkdown detects headings");
      assert(xMd.looksLikeMarkdown("Just a normal plain sentence.") === false, "looksLikeMarkdown ignores plain text");
      assert(xMd.looksLikeMarkdown("https://example.com/foo") === false, "looksLikeMarkdown ignores single bare URL");

      // Smart cover frontmatter aliases + leadingHeroImageIndex detection
      const heroMd = "---\nfeatured_image: assets/banner.webp\ndescription: 副标题摘要\n---\n# 标题\n\n![](assets/hero-top.png)\n\n正文首段";
      const heroParsed = xMd.parseMarkdown(heroMd, "hero.md");
      assert(heroParsed.cover?.href === "assets/banner.webp", "featured_image frontmatter alias recognized");
      assert(heroParsed.subtitle === "副标题摘要", "description frontmatter subtitle recognized");
      assert(heroParsed.leadingHeroImageIndex === 0, "Top image before body text marked as leadingHeroImageIndex=0");
      assert(tricky.leadingHeroImageIndex === -1, "Inline image after body paragraphs keeps leadingHeroImageIndex=-1");

      report.push({ name: "1. Markdown Token-AST Compiler & Edge Cases", status: "PASS" });
    }

    // Test 2: Background Remote Image SSRF & 302 Redirect Validation
    if (backgroundTestHook) {
      await backgroundTestHook();
      report.push({ name: "2. Remote Image 302 Redirect Follow & SSRF Guard", status: "PASS" });
    }

    // Test 3: Empty Draft Shadow Calibration + Concurrent Preupload + One-Shot Injection + Replay
    {
      const networkStats = { realInits: 0, gifStatusPolls: 0 };
      env.configureMockServer(networkStats);

      const mixed = xMd.parseMarkdown(fsFixtureText, "混排验收.md");
      let slotSeq = 0;
      const imageItems = [];
      const compiledBlocks = mixed.blocks.map((b) => {
        if (b.kind !== "image") return b;
        const slotId = `test-slot-${slotSeq++}`;
        const isGif = b.href.endsWith(".gif");
        const size = 2048 + slotSeq * 137;
        const bytes = new Uint8Array(size);
        bytes[0] = isGif ? 71 : 137;
        const file = new File([bytes], b.href.split("/").pop(), { type: isGif ? "image/gif" : "image/png" });
        imageItems.push({ slotId, file, animated: isGif });
        return { kind: "image-slot", slotId, animated: isGif };
      });

      const progressEvents = [];
      const preRes = await xMd.preuploadMediaBatch(imageItems, {
        concurrency: 4,
        endpoint: "http://mock.local/i/media/upload.json",
        onProgress: (p) => progressEvents.push(p.percent)
      });

      assert(preRes.uploaded === 5 && preRes.fallbacks === 0, `All 5 images pre-uploaded concurrently: ${JSON.stringify(preRes)}`);
      assert(networkStats.gifStatusPolls >= 1, "GIF STATUS polling executed until succeeded");
      assert(progressEvents.at(-1) === 100, "Byte progress reached 100%");
      const realInitsAfterPreupload = networkStats.realInits;

      // Inject entire 21-block mixed article (including 5 MEDIA blocks) in ONE SHOT (< 200ms)!
      const t0 = performance.now();
      const injectRes = await xMd.bridgeCall("inject-article", {
        mode: "replace",
        blocks: compiledBlocks
      });
      const injectMs = performance.now() - t0;

      assert(injectRes.injected === true, "One-shot injectArticle succeeded");
      assert(injectMs < 250, `One-shot injectArticle must complete in < 250ms (took ${injectMs.toFixed(1)}ms)`);
      assert(injectRes.imagesBound === 5, `All 5 MEDIA entities compiled directly in 1 push (got ${injectRes.imagesBound})`);
      assert(
        networkStats.realInits === realInitsAfterPreupload,
        `Zero network uploads during Phase 2 binding! (before=${realInitsAfterPreupload}, after=${networkStats.realInits})`
      );

      // Simulate React remounting a MediaBlock (unarmed spontaneous INIT for image #1's exact size)
      await env.triggerSpontaneousMediaRemount(imageItems[0].file);
      assert(
        networkStats.realInits === realInitsAfterPreupload,
        "Remounted MediaBlock hit session signature cache with 0 extra network uploads!"
      );

      // Verify exact final Draft.js ContentState structure & zero extra blank lines!
      const finalBlocks = env.inspectDraftBlocks();
      // Expected: 21 substantive blocks + 1 trailing empty unstyled block = 22 blocks!
      assert(
        finalBlocks.length === 22,
        `Transient split empty blocks cleaned up! Expected 22 blocks, got ${finalBlocks.length}`
      );
      assert(
        finalBlocks.at(-1).type === "unstyled" && finalBlocks.at(-1).text === "",
        "Exactly 1 trailing empty unstyled block preserved at end of article"
      );
      const nonTrailingEmpty = finalBlocks.slice(0, -1).filter((b) => b.type === "unstyled" && b.text === "");
      assert(nonTrailingEmpty.length === 0, "Zero unwanted blank blocks around images");

      // Verify entity types present in final ContentState:
      // Image slots use DIVIDER proxies inside EditorState so X's React `allMedia` check never pauses auto-save!
      const allEntities = finalBlocks.flatMap((b) => b.entities);
      const entityTypes = allEntities.map((e) => e.type);
      assert(entityTypes.includes("LINK"), "LINK entity present");
      assert(entityTypes.filter((t) => t === "MEDIA").length === 0, "Zero raw MEDIA entities in EditorState (prevents allMedia auto-save freeze)");
      const proxyDividers = allEntities.filter((e) => e.type === "DIVIDER" && e.data?.xmdSlotUuid);
      const realDividers = allEntities.filter((e) => e.type === "DIVIDER" && !e.data?.xmdSlotUuid);
      assert(proxyDividers.length === 5, `5 proxy DIVIDER entities created for image slots (got ${proxyDividers.length})`);
      assert(realDividers.length === 1, `1 genuine Markdown DIVIDER entity preserved (got ${realDividers.length})`);
      assert(entityTypes.filter((t) => t === "MARKDOWN").length === 3, "2 native tables + 1 code block stored as MARKDOWN entities");
      assert(entityTypes.includes("TWEET"), "TWEET entity present");

      report.push({ name: "3. Empty-Draft Calibration + One-Shot Full Injection + Memory Replay", status: "PASS" });
    }

    // Test 4: Cursor Splicing Mode (mode: "insert" into non-empty draft)
    {
      const snippet = xMd.parseMarkdown("## 插入小节\n\n插入的正文段落。", "snippet.md");
      await xMd.bridgeCall("inject-article", {
        mode: "insert",
        blocks: snippet.blocks
      });
      const afterInsert = env.inspectDraftBlocks();
      assert(
        afterInsert.some((b) => b.type === "header-two" && b.text === "插入小节"),
        "Snippet inserted cleanly into existing non-empty draft without wiping prior content"
      );
      assert(afterInsert.length === 24, `Expected 24 blocks after inserting 2 blocks, got ${afterInsert.length}`);

      report.push({ name: "4. Non-Empty Draft Cursor Splicing (mode: 'insert')", status: "PASS" });
    }

    // Test 5: Auto-Save GraphQL Guard (UpdateTitle never spoofs UpdateContent; GraphQL errors caught)
    {
      await env.simulateGraphqlMutation("ArticleEntityUpdateTitle", 200, { data: { ok: true } });
      const titleOnlySave = await xMd.bridgeCall("wait-autosave", { sinceOffsetMs: 50, timeoutMs: 120 });
      assert(titleOnlySave.saved === false, "ArticleEntityUpdateTitle must NOT prematurely satisfy wait-autosave!");

      await env.simulateGraphqlMutation("ArticleEntityUpdateContent", 200, {
        errors: [{ message: "GRAPHQL_VALIDATION_FAILED: invalid inline style" }]
      });
      const errSave = await xMd.bridgeCall("wait-autosave", { sinceOffsetMs: 100, timeoutMs: 120 });
      assert(
        errSave.saved === false && errSave.error?.includes("GRAPHQL_VALIDATION_FAILED"),
        "GraphQL errors inside HTTP 200 are caught and surfaced!"
      );

      await new Promise((r) => setTimeout(r, 20));
      // Stale 1-block empty-draft save must be ignored!
      await env.simulateGraphqlMutation(
        "ArticleEntityUpdateContent",
        200,
        { data: { article_entity_update_content: {} } },
        { variables: { content_state: { blocks: [{ text: "" }], entity_map: [] } } }
      );
      const staleSave = await xMd.bridgeCall("wait-autosave", { sinceOffsetMs: 15, timeoutMs: 100 });
      assert(staleSave.saved === false, "Stale 1-block UpdateContent must NOT satisfy wait-autosave!");

      // Simulate X's serializer stripping DIVIDER data to `{}` AND deduplicating all 6 DIVIDER blocks
      // (1 real Markdown divider + 5 image proxy blocks) onto a single entity_map entry `key: "0"`:
      // inspectAndEnsureOutgoingContentSave must preserve the real DIVIDER and upgrade all 5 image blocks
      // into 5 distinct MEDIA entities with exact mutability "Immutable" and DraftTweetImage/DraftTweetGif!
      const draftBlocks = env.inspectDraftBlocks();
      const wireBlocks = draftBlocks.map((b) => {
        const isDivider = b.entities.some((e) => e.type === "DIVIDER");
        return {
          key: b.key,
          text: b.text,
          type: b.type,
          depth: b.depth,
          inline_style_ranges: [],
          entity_ranges: isDivider ? [{ offset: 0, length: 1, key: 0 }] : [],
          data: {}
        };
      });
      let capturedOutgoing = null;
      await env.simulateGraphqlMutation(
        "ArticleEntityUpdateContent",
        200,
        { data: { article_entity_update_content: {} } },
        {
          variables: {
            article_entity: "2125964052392505344",
            content_state: {
              blocks: wireBlocks,
              entity_map: [
                {
                  key: "0",
                  value: {
                    type: "DIVIDER",
                    mutability: "Immutable",
                    data: {}
                  }
                }
              ]
            }
          }
        },
        (sentBody) => {
          capturedOutgoing = JSON.parse(sentBody);
        }
      );
      const outCs = capturedOutgoing?.variables?.content_state;
      const outMediaEntries = (outCs?.entity_map || []).filter((e) => e.value?.type === "MEDIA");
      const outDividerEntries = (outCs?.entity_map || []).filter((e) => e.value?.type === "DIVIDER");
      assert(outMediaEntries.length === 5, `Expected 5 upgraded MEDIA entities on wire, got ${outMediaEntries.length}`);
      assert(outDividerEntries.length === 1, `Real Markdown --- DIVIDER must stay intact (got ${outDividerEntries.length})`);
      assert(
        outMediaEntries.every(
          (e) =>
            e.value.mutability === "Immutable" &&
            typeof e.value.data.entity_key === "string" &&
            /^\d+$/u.test(e.value.data.media_items?.[0]?.media_id || "")
        ),
        "All 5 wire MEDIA entities carry mutability='Immutable', UUID entity_key, and numeric string media_id"
      );
      assert(
        outMediaEntries.some((e) => e.value.data.media_items[0].media_category === "DraftTweetGif"),
        "Animated GIF slot upgraded with DraftTweetGif category"
      );
      const realSave = await xMd.bridgeCall("wait-autosave", { sinceOffsetMs: 200, timeoutMs: 400 });
      assert(realSave.saved === true, "Verified full-block ArticleEntityUpdateContent HTTP 200 resolves saved: true");

      // Cover save mutation tracking (`ArticleEntityUpdateCoverMedia` -> `wait-cover-save`)
      await env.simulateGraphqlMutation("ArticleEntityUpdateCoverMedia", 200, {
        data: { article_entity_update_cover_media: {} }
      });
      const coverSaved = await xMd.bridgeCall("wait-cover-save", { sinceOffsetMs: 200, timeoutMs: 250 });
      assert(coverSaved.saved === true, "ArticleEntityUpdateCoverMedia HTTP 200 resolves wait-cover-save");

      report.push({ name: "5. GraphQL Auto-Save & Cover-Save Guard", status: "PASS" });
    }

    // Test 6: Lexical & Draft.js Cursor Splicing Guard (Never Jumps to Top!)
    if (env.testLexicalCursorSplicing) {
      await env.testLexicalCursorSplicing(xMd);
      report.push({ name: "6. Lexical & Draft.js Cursor Splicing (No Top-Jump Regression)", status: "PASS" });
    }

    return report;
  }

  // --- Wire Mock Environment & Execute ---

  function setupMockDraftAndNetwork(composerBody, win = globalThis) {
    let editorState = createEmptyMockEditorState();
    let localMediaCounter = 1;
    let mockStats = { realInits: 0, gifStatusPolls: 0 };
    let nextServerMediaId = 9000001;
    const serverTickets = new Map();

    // Patch base transport inside MockXHR so internal uploads hit our mock server while non-bypass XHR goes through fast-bridge!
    envInstallServerHook((method, url, body) => {
      const u = new URL(url, "http://mock.local");
      const cmd = (u.searchParams.get("command") || "").toUpperCase();
      if (cmd === "INIT") {
        mockStats.realInits += 1;
        // Simulate transient 502 once on the 2nd upload to prove automatic retry!
        if (mockStats.realInits === 2 && !serverTickets.has("retried_once")) {
          serverTickets.set("retried_once", true);
          return { status: 502, body: "Bad Gateway" };
        }
        const id = String(nextServerMediaId++);
        const cat = u.searchParams.get("media_category") || "tweet_image";
        serverTickets.set(id, { cat, polls: 0, bytes: Number(u.searchParams.get("total_bytes") || 0) });
        return {
          status: 202,
          body: JSON.stringify({ media_id: Number(id), media_id_string: id, expires_after_secs: 86400 })
        };
      }
      if (cmd === "APPEND") {
        return { status: 204, body: "" };
      }
      if (cmd === "FINALIZE") {
        const id = u.searchParams.get("media_id");
        const rec = serverTickets.get(id);
        if (rec?.cat === "tweet_gif") {
          return {
            status: 200,
            body: JSON.stringify({
              media_id_string: id,
              processing_info: { state: "pending", check_after_secs: 0.05 }
            })
          };
        }
        return {
          status: 200,
          body: JSON.stringify({ media_id_string: id, size: rec?.bytes || 1024 })
        };
      }
      if (cmd === "STATUS") {
        const id = u.searchParams.get("media_id");
        mockStats.gifStatusPolls += 1;
        return {
          status: 200,
          body: JSON.stringify({
            media_id_string: id,
            processing_info: { state: "succeeded", progress_percent: 100 }
          })
        };
      }
      return { status: 404, body: "Not found" };
    });

    function runClientMediaUpload(file, onMediaId) {
      const cat = file.type === "image/gif" ? "tweet_gif" : "tweet_image";
      const xhrInit = new win.XMLHttpRequest();
      xhrInit.open(
        "POST",
        `http://mock.local/i/media/upload.json?command=INIT&total_bytes=${file.size}&media_type=${encodeURIComponent(file.type)}&media_category=${cat}`
      );
      xhrInit.addEventListener("load", () => {
        const initJson = JSON.parse(xhrInit.responseText);
        const mediaId = initJson.media_id_string;
        const xhrApp = new win.XMLHttpRequest();
        xhrApp.open("POST", `http://mock.local/i/media/upload.json?command=APPEND&media_id=${mediaId}&segment_index=0`);
        xhrApp.addEventListener("load", () => {
          const xhrFin = new win.XMLHttpRequest();
          xhrFin.open("POST", `http://mock.local/i/media/upload.json?command=FINALIZE&media_id=${mediaId}`);
          xhrFin.addEventListener("load", () => {
            onMediaId?.(mediaId);
          });
          xhrFin.send();
        });
        const fd = new win.FormData();
        fd.append("media", file);
        xhrApp.send(fd);
      });
      xhrInit.send();
    }

    const editorNode = {
      _latestEditorState: editorState,
      _blockSelectEvents: false,
      props: {
        editorState,
        blockRenderMap: new ImmMap([
          ["unstyled", {}],
          ["header-two", {}],
          ["header-three", {}],
          ["blockquote", {}],
          ["unordered-list-item", {}],
          ["ordered-list-item", {}],
          ["atomic", {}]
        ]),
        onChange(next) {
          editorState = next;
          editorNode._latestEditorState = next;
          editorNode.props.editorState = next;
        },
        // Authentic X DraftEditor wrapper behavior: handleDroppedFiles returns "handled" as a no-op guard!
        handleDroppedFiles() {
          return "handled";
        },
        handlePastedText(text, html) {
          if (html && html.includes("<b>B</b><i>I</i><s>S</s><code>C</code>")) {
            const chars = new ImmList([
              MockCharMeta.create({ style: new ImmSet(["BOLD"]) }),
              MockCharMeta.create({ style: new ImmSet(["ITALIC"]) }),
              MockCharMeta.create({ style: new ImmSet(["STRIKETHROUGH"]) }),
              MockCharMeta.create({ style: new ImmSet(["CODE"]) })
            ]);
            const blk = new MockContentBlock({ key: "cal0", type: "unstyled", text: "BISC", characterList: chars });
            const st = new MockEditorState(new MockContentState(new ImmMap([["cal0", blk]])), new MockSelection());
            // Authentic X behavior: handlePastedText calls props.onChange directly, NOT editor.update!
            editorNode.props.onChange(st);
            return "handled";
          }
          return "not-handled";
        }
      },
      update(next) {
        editorNode._latestEditorState = next;
        editorNode.props.onChange(next);
      }
    };

    composerBody.__reactFiber$mock = {
      return: {
        stateNode: editorNode,
        return: null
      }
    };

    return {
      configureMockServer(statsObj) {
        mockStats = statsObj;
      },
      triggerSpontaneousMediaRemount(file) {
        return new Promise((resolve) => runClientMediaUpload(file, resolve));
      },
      simulateGraphqlMutation(opName, status, jsonBody, reqPayload = {}, onSent = null) {
        return new Promise((resolve) => {
          const prevHook = serverTransport;
          serverTransport = (m, u, b) => {
            if (u.includes(`/i/api/graphql/qid/${opName}`)) {
              onSent?.(b);
              return { status, body: JSON.stringify(jsonBody) };
            }
            return prevHook ? prevHook(m, u, b) : { status: 200, body: "{}" };
          };
          const xhr = new win.XMLHttpRequest();
          xhr.open("POST", `http://mock.local/i/api/graphql/qid/${opName}`);
          xhr.addEventListener("loadend", () => {
            serverTransport = prevHook;
            resolve();
          });
          xhr.send(JSON.stringify(reqPayload));
        });
      },
      inspectDraftBlocks() {
        const content = editorNode._latestEditorState.getCurrentContent();
        return content.getBlocksAsArray().map((b) => {
          const entities = [];
          const text = b.getText();
          for (let i = 0; i < text.length; i += 1) {
            const ek = b.getEntityAt(i);
            if (ek && !entities.some((e) => e.key === ek)) {
              const inst = content.getEntity(ek);
              entities.push({ key: ek, type: inst.getType(), data: inst.getData() });
            }
          }
          return { key: b.getKey(), type: b.getType(), depth: b.getDepth(), text, entities };
        });
      }
    };
  }

  let serverTransport = null;
  function envInstallServerHook(fn) {
    serverTransport = fn;
  }

  // --- Node.js CLI Bootstrap ---
  if (typeof process !== "undefined" && process.versions?.node && typeof document === "undefined") {
    const fs = require("fs");
    const path = require("path");
    const vm = require("vm");
    const crypto = require("crypto");

    const listeners = new Map();
    const docElAttrs = new Map();
    const bodyListeners = new Map();

    const composerBody = {
      addEventListener(type, fn) {
        if (!bodyListeners.has(type)) bodyListeners.set(type, []);
        bodyListeners.get(type).push(fn);
      },
      dispatchEvent(ev) {
        for (const fn of bodyListeners.get(ev.type) || []) fn(ev);
        return true;
      },
      focus() {},
      getClientRects: () => [{ width: 600, height: 400 }],
      querySelector: () => ({})
    };

    class BaseMockXHR extends EventTarget {
      constructor() {
        super();
        this.upload = new EventTarget();
        this.readyState = 0;
        this.status = 0;
        this.statusText = "";
        this.responseText = "";
        this.responseType = "";
        this.headers = {};
      }
      open(method, url) {
        this._method = method;
        this._url = url;
        this.readyState = 1;
      }
      setRequestHeader(k, v) {
        this.headers[k] = v;
      }
      abort() {}
      send(body) {
        setTimeout(() => {
          const res = serverTransport ? serverTransport(this._method, this._url, body) : { status: 200, body: "{}" };
          const total = body instanceof Blob ? body.size : 64;
          this.upload.dispatchEvent(Object.assign(new Event("progress"), { lengthComputable: true, loaded: total, total }));
          this.status = res.status;
          this.responseText = res.body;
          this.readyState = 4;
          this.dispatchEvent(new Event("readystatechange"));
          this.dispatchEvent(new Event("load"));
          this.dispatchEvent(new Event("loadend"));
        }, 5);
      }
    }

    class MockDataTransfer {
      constructor() {
        this._data = new Map();
        this.files = [];
        this.items = {
          add: (file) => this.files.push(file)
        };
      }
      setData(k, v) {
        this._data.set(k, v);
      }
      getData(k) {
        return this._data.get(k) || "";
      }
    }

    class MockClipboardEvent extends Event {
      constructor(type, init = {}) {
        super(type, init);
        this.clipboardData = init.clipboardData || new MockDataTransfer();
      }
    }

    class MockProgressEvent extends Event {
      constructor(type, init = {}) {
        super(type);
        this.lengthComputable = Boolean(init.lengthComputable);
        this.loaded = init.loaded || 0;
        this.total = init.total || 0;
      }
    }

    const sandbox = {
      console,
      setTimeout,
      clearTimeout,
      performance,
      crypto: crypto.webcrypto,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      Intl,
      Blob,
      File,
      FormData,
      Headers,
      Response,
      Event,
      EventTarget,
      DOMException,
      DataTransfer: MockDataTransfer,
      ClipboardEvent: MockClipboardEvent,
      ProgressEvent: MockProgressEvent,
      XMLHttpRequest: BaseMockXHR,
      fetch: async () => new Response("{}", { status: 200 }),
      atob: (s) => Buffer.from(s, "base64").toString("binary"),
      btoa: (s) => Buffer.from(s, "binary").toString("base64"),
      navigator: { language: "zh-CN" },
      location: {
        hostname: "mock.local",
        origin: "http://mock.local",
        pathname: "/compose/articles/edit/12345",
        href: "http://mock.local/compose/articles/edit/12345"
      },
      document: {
        readyState: "complete",
        cookie: "ct0=mock_csrf_token_123",
        documentElement: {
          lang: "zh",
          setAttribute: (k, v) => docElAttrs.set(k, v),
          getAttribute: (k) => docElAttrs.get(k) || null
        },
        querySelector(sel) {
          if (sel.includes("composer")) return composerBody;
          return null;
        },
        querySelectorAll: () => []
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      postMessage(data) {
        setTimeout(() => {
          const ev = { data, origin: "http://mock.local", source: vmGlobal };
          for (const fn of listeners.get("message") || []) fn(ev);
        }, 1);
      }
    };
    vm.createContext(sandbox);
    const vmGlobal = vm.runInContext("this.window = this; this.globalThis = this; this;", sandbox);

    const rootDir = path.resolve(__dirname, "..");
    for (const rel of [
      "extension/vendor/marked.js",
      "extension/vendor/js-yaml.js",
      "extension/fast-bridge.js",
      "extension/markdown.js",
      "extension/media.js",
      "extension/editor.js"
    ]) {
      vm.runInContext(fs.readFileSync(path.join(rootDir, rel), "utf8"), sandbox, { filename: rel });
    }

    // Background SSRF & Redirect unit test
    async function testBackgroundSecurity() {
      let mockRedirectTarget = "https://cdn.example.com/final.png";
      const bgSandbox = {
        console,
        URL,
        AbortSignal,
        btoa: sandbox.btoa,
        chrome: {
          storage: { local: { get: async () => ({}), set: async () => {} } },
          runtime: {
            onMessage: {
              addListener(fn) {
                bgSandbox._listener = fn;
              }
            }
          }
        },
        fetch: async (_url, opts) => {
          assert(opts.redirect === "follow", "background.js uses redirect: 'follow'");
          const bytes = new Uint8Array([137, 80, 78, 71]);
          return {
            ok: true,
            status: 200,
            url: mockRedirectTarget,
            headers: new Map([
              ["content-type", "image/png"],
              ["content-length", "4"]
            ]),
            body: {
              getReader() {
                let read = false;
                return {
                  async read() {
                    if (read) return { done: true };
                    read = true;
                    return { done: false, value: bytes };
                  },
                  async cancel() {}
                };
              }
            }
          };
        }
      };
      vm.createContext(bgSandbox);
      vm.runInContext(fs.readFileSync(path.join(rootDir, "extension/background.js"), "utf8"), bgSandbox);

      const callBg = (url) =>
        new Promise((resolve, reject) => {
          bgSandbox._listener(
            { source: "x-md", action: "image", url },
            { frameId: 0, tab: { id: 1 }, url: "https://x.com/compose/articles/edit/1" },
            (resp) => (resp.error ? reject(new Error(resp.error)) : resolve(resp.result))
          );
        });

      // 1. Public 302 redirect succeeds
      mockRedirectTarget = "https://objects.githubusercontent.com/pic.png";
      const okRes = await callBg("https://raw.githubusercontent.com/user/repo/main/pic.png");
      assert(okRes.finalUrl === mockRedirectTarget && okRes.data.length > 0, "302 redirect to public CDN succeeded");

      // 2. Redirect to private LAN / localhost / metadata IP is blocked!
      for (const bad of ["http://127.0.0.1/secret", "http://192.168.1.1/admin", "http://169.254.169.254/latest", "http://[::1]:8080/"]) {
        mockRedirectTarget = bad;
        let blocked = false;
        try {
          await callBg("https://public.example.com/redirect");
        } catch {
          blocked = true;
        }
        assert(blocked, `SSRF redirect to ${bad} was blocked`);
      }
      // 3. Default settings include autoFormatPaste: true and can be toggled to false
      const callBgAction = (payload) =>
        new Promise((resolve, reject) => {
          bgSandbox._listener(
            { source: "x-md", ...payload },
            { frameId: 0, tab: { id: 1 }, url: "https://x.com/compose/articles/edit/1" },
            (resp) => (resp.error ? reject(new Error(resp.error)) : resolve(resp.result))
          );
        });
      const initialSettings = await callBgAction({ action: "settings-get" });
      assert(initialSettings.autoFormatPaste === true, "DEFAULT_SETTINGS.autoFormatPaste defaults to true");
      const updatedSettings = await callBgAction({ action: "settings-set", settings: { autoFormatPaste: false } });
      assert(updatedSettings.autoFormatPaste === false, "settings-set persists autoFormatPaste: false");
    }

    async function testLexicalCursorSplicing(xMd) {
      // Build an in-memory Lexical editor on composerBody with 4 blocks:
      // [0] "第一段", [1] "" (empty line), [2] "第二段", [3] "第三段"
      // Deliberately set stale Lexical _selection to root:0 (the exact condition that caused top-jumps!)
      const makePara = (text) => ({
        children: text ? [{ detail: 0, format: 0, mode: "normal", style: "", text, type: "text", version: 1 }] : [],
        direction: null,
        format: "",
        indent: 0,
        textFormat: 0,
        textStyle: "",
        type: "paragraph",
        version: 1
      });
      let lexJson = {
        root: {
          children: [makePara("第一段"), makePara(""), makePara("第二段"), makePara("第三段")],
          direction: null,
          format: "",
          indent: 0,
          type: "root",
          version: 1
        }
      };
      const buildMockState = (json, staleRootZero = true) => {
        const nodeMap = new Map();
        const childKeys = json.root.children.map((_, i) => `k${i}`);
        nodeMap.set("root", {
          __key: "root",
          __children: childKeys,
          getChildrenKeys: () => childKeys,
          getWritable() { return this; },
          getChildAtIndex: () => null,
          getLastChild: () => null
        });
        childKeys.forEach((k) => nodeMap.set(k, { __key: k, __parent: "root" }));
        return {
          _nodeMap: nodeMap,
          _selection: staleRootZero
            ? { anchor: { key: "root", offset: 0, type: "element" }, focus: { key: "root", offset: 0, type: "element" } }
            : null,
          read: (fn) => fn(),
          toJSON: () => JSON.parse(JSON.stringify(json))
        };
      };
      let currentLexState = buildMockState(lexJson, true);
      const mockLexicalEditor = {
        getRootElement: () => composerBody,
        getEditorState: () => currentLexState,
        parseEditorState: (nextJson) => {
          lexJson = JSON.parse(JSON.stringify(nextJson));
          return buildMockState(lexJson, true);
        },
        setEditorState: (st) => {
          currentLexState = st;
        },
        update: (fn, opts) => {
          mockLexicalEditor._pendingEditorState = currentLexState;
          fn();
          opts?.onUpdate?.();
        }
      };

      const savedFiber = composerBody.__reactFiber$mock;
      composerBody.__lexicalEditor = mockLexicalEditor;
      try {
        // Case A: Paste on empty line at index 1 while Lexical _selection is stale at root:0 -> MUST replace index 1, NOT jump to top!
        const snip1 = xMd.parseMarkdown("**插入内容A**", "snip1.md");
        await xMd.bridgeCall("inject-article", {
          mode: "insert",
          blocks: snip1.blocks,
          cursorHint: { atRootOffset: -1, blockIndex: 1, blockKey: "", atBlockStart: true, atBlockEnd: true, blockText: "", totalBlocks: 4 }
        });
        let texts = lexJson.root.children.map((n) => (n.children || []).map((c) => c.text || "").join(""));
        assert(texts[0] === "第一段" && texts[1] === "插入内容A" && texts[2] === "第二段", `Empty-line paste spliced at index 1 (got ${JSON.stringify(texts)})`);

        // Case B: Paste at end of non-empty block index 2 ("第二段") while _selection is stale at root:0 -> inserts after index 2
        const snip2 = xMd.parseMarkdown("## 中间小节", "snip2.md");
        await xMd.bridgeCall("inject-article", {
          mode: "insert",
          blocks: snip2.blocks,
          cursorHint: { atRootOffset: -1, blockIndex: 2, blockKey: "", atBlockStart: false, atBlockEnd: true, blockText: "第二段", totalBlocks: lexJson.root.children.length }
        });
        texts = lexJson.root.children.map((n) => (n.children || []).map((c) => c.text || "").join(""));
        assert(texts[2] === "第二段" && texts[3] === "中间小节" && texts[4] === "第三段", `Non-empty block paste inserted after index 2 (got ${JSON.stringify(texts)})`);

        // Case C: Paste at start of non-empty block index 4 ("第三段") -> inserts right BEFORE index 4
        const snip3 = xMd.parseMarkdown("前插段落", "snip3.md");
        await xMd.bridgeCall("inject-article", {
          mode: "insert",
          blocks: snip3.blocks,
          cursorHint: { atRootOffset: -1, blockIndex: 4, blockKey: "", atBlockStart: true, atBlockEnd: false, blockText: "第三段", totalBlocks: lexJson.root.children.length }
        });
        texts = lexJson.root.children.map((n) => (n.children || []).map((c) => c.text || "").join(""));
        assert(texts[4] === "前插段落" && texts[5] === "第三段", `atBlockStart paste inserted before index 4 (got ${JSON.stringify(texts)})`);

        // Case D: mode: "append" with stale root:0 selection -> MUST append at end, never top!
        const snip4 = xMd.parseMarkdown("文末追加段落", "snip4.md");
        await xMd.bridgeCall("inject-article", {
          mode: "append",
          blocks: snip4.blocks
        });
        texts = lexJson.root.children.map((n) => (n.children || []).map((c) => c.text || "").join(""));
        const nonEmptyTexts = texts.filter(Boolean);
        assert(nonEmptyTexts[0] === "第一段" && nonEmptyTexts.at(-1) === "文末追加段落", `mode:'append' appended at end (got ${JSON.stringify(nonEmptyTexts)})`);

        // Case E: mode: "insert" WITHOUT cursorHint when unfocused & _selection is stale root:0 -> falls back to append at end, NOT top!
        const snip5 = xMd.parseMarkdown("无焦点兜底段落", "snip5.md");
        await xMd.bridgeCall("inject-article", {
          mode: "insert",
          blocks: snip5.blocks
        });
        texts = lexJson.root.children.map((n) => (n.children || []).map((c) => c.text || "").join(""));
        const nonEmpty2 = texts.filter(Boolean);
        assert(nonEmpty2[0] === "第一段" && nonEmpty2.at(-1) === "无焦点兜底段落", `Unfocused root:0 fallback does not jump to top (got ${JSON.stringify(nonEmpty2)})`);
      } finally {
        delete composerBody.__lexicalEditor;
        composerBody.__reactFiber$mock = savedFiber;
      }

      // Case F: Draft.js with X Articles blockRenderMap (header-one = Heading, header-two = Subheading)
      const draftNode = composerBody.__reactFiber$mock.return.stateNode;
      const origRenderMap = draftNode.props.blockRenderMap;
      draftNode.props.blockRenderMap = new ImmMap([
        ["unstyled", {}],
        ["header-one", {}],
        ["header-two", {}],
        ["blockquote", {}],
        ["unordered-list-item", {}],
        ["ordered-list-item", {}],
        ["atomic", {}]
      ]);
      try {
        const headingMd = "# 第一章\n\n# 第二章\n\n## 第二章副标题\n\n正文";
        const parsedH = xMd.parseMarkdown(headingMd, "headings.md");
        await xMd.bridgeCall("inject-article", { mode: "replace", blocks: parsedH.blocks });
        const draftOut = draftNode._latestEditorState
          .getCurrentContent()
          .getBlocksAsArray()
          .map((b) => [b.getType(), b.getText()]);
        assert(
          draftOut[0][0] === "header-one" && draftOut[0][1] === "第一章" &&
          draftOut[1][0] === "header-one" && draftOut[1][1] === "第二章" &&
          draftOut[2][0] === "header-two" && draftOut[2][1] === "第二章副标题",
          `Draft.js with header-one maps # -> header-one and ## -> header-two (got ${JSON.stringify(draftOut)})`
        );
      } finally {
        draftNode.props.blockRenderMap = origRenderMap;
      }
    }

    const mockHarness = setupMockDraftAndNetwork(composerBody, vmGlobal);
    const fixtureText = fs.readFileSync(path.join(rootDir, "examples/混排验收.md"), "utf8");

    runAllTests({
      xMd: sandbox.xMd,
      fsFixtureText: fixtureText,
      backgroundTestHook: testBackgroundSecurity,
      testLexicalCursorSplicing,
      ...mockHarness
    })
      .then((res) => {
        console.log(JSON.stringify({ allPassed: true, count: res.length, results: res }, null, 2));
        process.exit(0);
      })
      .catch((err) => {
        console.error("TEST FAILED:", err);
        process.exit(1);
      });
  } else if (typeof window !== "undefined") {
    // Browser runner for tests/image-import.html
    window.addEventListener("DOMContentLoaded", async () => {
      const out = document.getElementById("results");
      try {
        const body = document.querySelector('[data-testid="composer"]');
        // Override XMLHttpRequest send for mock.local in browser mode
        const origOpen = XMLHttpRequest.prototype.open;
        const origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function (m, u, ...rest) {
          this.__mockUrl = u;
          this.__mockMethod = m;
          return origOpen.call(this, m, u, ...rest);
        };
        XMLHttpRequest.prototype.send = function (b) {
          if (String(this.__mockUrl || "").includes("mock.local") && serverTransport) {
            setTimeout(() => {
              const res = serverTransport(this.__mockMethod, this.__mockUrl, b);
              Object.defineProperty(this, "status", { configurable: true, get: () => res.status });
              Object.defineProperty(this, "responseText", { configurable: true, get: () => res.body });
              Object.defineProperty(this, "readyState", { configurable: true, get: () => 4 });
              this.dispatchEvent(new Event("load"));
              this.dispatchEvent(new Event("loadend"));
            }, 5);
            return;
          }
          return origSend.call(this, b);
        };

        const harness = setupMockDraftAndNetwork(body);
        const sampleMd = "# 测试标题\n\n正文 **粗体** [链接](https://x.com)\n\n---\n\nhttps://x.com/jack/status/20\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```bash\necho ok\n```";
        // For browser quick run without fs, verify 0-image + mock image pipeline
        const fullMd = "---\ntitle: X MD 混排验收\ncover: media/cover.png\n---\n# X MD 混排验收\n\n正文 **粗体** *斜体* ~~删除线~~ `代码` [链接](https://help.x.com/en/using-x/articles)\n\n![](media/one.jpg)\n![](media/two.webp)\n![[media/flow.svg|640]]\n![](media/three.avif)\n![](media/motion.gif)\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n| C | D |\n| - | - |\n| 3 | 4 |\n\n```bash\necho 1\n```\n\n> 引用\n\n---\n\nhttps://x.com/jack/status/20\n\n末段";
        const results = await runAllTests({
          xMd: window.xMd,
          fsFixtureText: fullMd || sampleMd,
          ...harness
        });
        out.textContent = JSON.stringify({ allPassed: true, results }, null, 2);
      } catch (err) {
        out.textContent = "FAILED: " + (err?.stack || err?.message);
      }
    });
  }
})();
