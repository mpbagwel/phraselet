const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadPopup(response = { ok: true, added: 1, updated: 0 }, { aiEnrichment = false } = {}) {
  const elements = new Map();
  const messages = [];
  const writes = [];
  const document = {
    addEventListener() {},
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, {
        listeners: {}, addEventListener(type, handler) { this.listeners[type] = handler; },
        classList: { toggle() {}, remove() {} }, dataset: {},
        textContent: selector === "#save-selection span" ? "Capture selection" : ""
      });
      return elements.get(selector);
    }
  };
  const context = vm.createContext({
    document, URL, Error, SyntaxError, setTimeout() {}, clearTimeout() {},
    FEATURES: { aiEnrichment }, MAX_IMPORT_FILE_BYTES: 32 * 1024 * 1024,
    chrome: {
      runtime: { async sendMessage(message) { messages.push(structuredClone(message)); return response; } },
      storage: { local: { async set(value) { writes.push(value); } } }
    }
  });
  const source = fs.readFileSync(path.join(__dirname, "../src/popup.js"), "utf8");
  vm.runInContext(source.replace(/import\s+\{[^}]*\}\s+from\s+"[^"]+";/g, ""), context);
  return { context, elements, messages, writes };
}

test("capture highlights the new card once regardless of storage notification order", async () => {
  for (const storageFirst of [true, false]) {
    const { context, elements, messages } = loadPopup({ ok: true, cardId: "new" });
    const timers = new Map();
    context.setTimeout = (fn, ms) => timers.set(ms, fn);
    const classes = new Set();
    let scrolls = 0;
    const card = {
      dataset: { cardId: "new" }, scrollIntoView() { scrolls++; },
      classList: { add: name => classes.add(name), remove: name => classes.delete(name) }
    };
    const update = () => {
      vm.runInContext('cards = [{id: "new"}]', context);
      elements.get("#cards").querySelectorAll = () => [card];
      context.highlightCapturedCard();
    };
    if (storageFirst) update();
    await elements.get("#save-selection").listeners.click();
    assert.deepEqual(messages, [{ type: "PHRASELET_SAVE_ACTIVE_SELECTION" }]);
    assert.equal(elements.get("#save-selection span").textContent, "Saved");
    if (!storageFirst) update();
    context.highlightCapturedCard();
    assert.equal(scrolls, 1);
    assert.ok(classes.has("is-focused"));
    timers.forEach(fn => fn());
    assert.equal(classes.size, 0);
    assert.equal(elements.get("#save-selection span").textContent, "Capture selection");
  }
});

test("a filtered capture leaves the view intact and does not highlight on clearing filters", async () => {
  const { context, elements } = loadPopup({ ok: true, cardId: "new" });
  vm.runInContext('cards = [{id: "new"}]', context);
  elements.get("#search").value = "writing";
  elements.get("#tag-filter").value = "idioms";
  elements.get("#view-filter").value = "archived";
  elements.get("#cards").querySelectorAll = () => [];
  await elements.get("#save-selection").listeners.click();
  assert.equal(elements.get("#save-selection span").textContent, "Saved");
  assert.equal(elements.get("#search").value, "writing");
  assert.equal(elements.get("#tag-filter").value, "idioms");
  assert.equal(elements.get("#view-filter").value, "archived");
  assert.equal(vm.runInContext("pendingCaptureId", context), null);
});

test("capture keeps duplicate, shortened and failed saves distinct", async () => {
  const { elements } = loadPopup({ ok: true, duplicate: true, truncated: true });
  await elements.get("#save-selection").listeners.click();
  assert.equal(elements.get("#save-selection span").textContent, "Already saved");
  assert.match(elements.get("#library-status").textContent, /shortened selection/);
  const failed = loadPopup({ ok: false, error: "Select some text on the page first." });
  await failed.elements.get("#save-selection").listeners.click();
  assert.equal(failed.elements.get("#save-selection span").textContent, "Capture selection");
  assert.match(failed.elements.get("#library-status").textContent, /Select some text/);
  assert.equal(failed.elements.get("#save-selection").disabled, false);
});

test("popup edits send only changed fields and never write a cached library", async () => {
  const app = loadPopup();
  vm.runInContext('cards = [{id: "one", selectedText: "First", contextText: "Context", sourceTitle: "Title", note: "Before", tags: ["keep"]}]', app.context);
  const values = { selectedText: "First", contextText: "Context", sourceTitle: "Title", note: "After" };
  await app.context.saveCardEdits({ dataset: { id: "one" }, elements: { namedItem: (name) => ({ value: values[name] }) } });
  assert.deepEqual(app.messages, [{ type: "PHRASELET_UPDATE_CARD", cardId: "one", changes: { note: "After" } }]);
  assert.deepEqual(app.writes, []);
});

test("contextual understanding labels generated text, previews the bounded payload, and escapes content", () => {
  const app = loadPopup(undefined, { aiEnrichment: true });
  const markup = app.context.renderCard({ id: "one", selectedText: "A phrase", contextText: "x".repeat(1500),
    note: "My note", tags: [], ai: { status: "enriched", summary: '<img src=x onerror="bad()">', contextMeaning: "Meaning here.", examples: ["A generated example."] } });
  assert.match(markup, /AI explanation/);
  assert.match(markup, /AI can make mistakes\./);
  assert.match(markup, /Generated example/);
  assert.match(markup, /data-panel-id="edit"[^]*?Remove AI explanation[^]*?<\/div>/);
  const panel = markup.match(/<section[^>]*data-panel-id="understand"[^]*?<\/section>/)[0];
  assert.doesNotMatch(panel, /<button|Text shared with the provider/);
  const ready = app.context.renderUnderstanding({ id: "one", selectedText: "A phrase", contextText: "x".repeat(1500) }, "panel");
  assert.match(ready, /Text shared with the provider/);
  assert.match(ready, /first 1,200 characters/);
  assert.ok(ready.includes("x".repeat(1200) + "</p>"));
  assert.match(ready, /Explain in context/);
  assert.doesNotMatch(ready, /AI settings|AI can make mistakes/);
  const pending = app.context.renderUnderstanding({ id: "one", ai: { status: "pending" } }, "panel");
  assert.match(pending, /Cancel explanation/);
  assert.doesNotMatch(pending, /data-action="enrich"/);
  const retry = app.context.renderUnderstanding({ id: "one", ai: { status: "needs_api_key", summary: "Set up a key" } }, "panel");
  assert.match(retry, /Explain in context/);
  assert.match(markup, /&lt;img/);
  assert.doesNotMatch(markup, /<img/);
  const base = loadPopup();
  assert.doesNotMatch(base.context.renderCard({ id: "one", selectedText: "A phrase", tags: [] }), /AI explanation|data-action="enrich"/);
});

test("an explanation failure restores the request control and shows the error", async () => {
  const app = loadPopup({ ok: false, error: "Provider unavailable." }, { aiEnrichment: true });
  const button = { dataset: { action: "enrich", id: "one" }, disabled: false, textContent: "Explain in context" };
  await app.elements.get("#cards").listeners.click({ target: { closest: () => button } });
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, "Explain in context");
  assert.deepEqual(app.messages, [{ type: "PHRASELET_ENRICH_CARD", cardId: "one" }]);
  assert.equal(app.elements.get("#library-status").textContent, "Provider unavailable");
});

test("editing a phrase in the AI popup never requests enrichment", async () => {
  const app = loadPopup(undefined, { aiEnrichment: true });
  vm.runInContext('cards = [{id: "one", selectedText: "Before", contextText: "", sourceTitle: "", note: ""}]', app.context);
  const values = { selectedText: "After", contextText: "", sourceTitle: "", note: "" };
  await app.context.saveCardEdits({ dataset: { id: "one" }, elements: { namedItem: (name) => ({ value: values[name] }) } });
  assert.deepEqual(app.messages, [{ type: "PHRASELET_UPDATE_CARD", cardId: "one", changes: { selectedText: "After" } }]);
});

test("popup import accepts backups above 5 MiB without resetting the full-backup reminder", async () => {
  const app = loadPopup();
  const payload = { schemaVersion: 3, cards: [{ id: "one", selectedText: "First" }] };
  app.elements.get("#import-file").files = [{ size: 6 * 1024 * 1024, text: async () => JSON.stringify(payload) }];
  await app.context.importCards();
  assert.deepEqual(app.messages, [{ type: "PHRASELET_IMPORT_CARDS", payload }]);
  assert.deepEqual(app.writes, []);
  assert.equal(app.elements.get("#library-status").textContent, "Import complete: 1 added");
});

test("popup rejects over-limit files before reading and shows worker failures", async () => {
  const app = loadPopup({ ok: false, error: "Library is full" });
  app.elements.get("#import-file").files = [{ size: 33 * 1024 * 1024, text() { assert.fail("Must not read oversized file"); } }];
  await app.context.importCards();
  assert.equal(app.messages.length, 0);
  assert.match(app.elements.get("#library-status").textContent, /32 MB/);
  app.elements.get("#import-file").files = [{ size: 100, text: async () => '{"cards":[]}' }];
  await app.context.importCards();
  assert.equal(app.elements.get("#library-status").textContent, "Library is full");
  assert.deepEqual(app.writes, []);
});

test("on-device controls default off, keep saved explanations readable and require context", () => {
  const { context } = loadPopup(undefined, { aiEnrichment: true });
  context.FEATURES.onDevice = true;
  const card = { id: "one", selectedText: "bank", contextText: "The river bank.", tags: [] };
  assert.doesNotMatch(context.renderCard(card), /AI explanation|data-action="enrich"/);
  const saved = context.renderCard({ ...card, ai: { status: "enriched", contextMeaning: "<shore>" } });
  assert.match(saved, /Possible meaning in context/);
  assert.match(saved, /&lt;shore&gt;/);
  assert.match(saved, /Remove AI explanation/);
  vm.runInContext("localExplanations = true", context);
  const visible = context.renderCard(card);
  assert.match(visible, /Explain in context/);
  assert.match(visible, /on this device/);
  assert.doesNotMatch(visible, /provider|shared|API key/);
  const missing = context.renderCard({ ...card, contextText: "bank" });
  assert.match(missing, /Add surrounding text in Edit/);
  assert.doesNotMatch(missing, /data-action="enrich"/);
});

test("reading puts context first and keeps destructive actions out of the summary", () => {
  const { context } = loadPopup(undefined, { aiEnrichment: true });
  const html = context.renderCard({
    id: "one", selectedText: "a < b", sourceUrl: "https://example.org",
    sourceTitle: "Reading & notes", contextText: "Here A < B & C > D.",
    tags: ["reading", "math", "examples"]
  });
  const [summary, details] = html.split('<div class="card-details"');
  assert.match(summary, /aria-expanded="false" aria-controls="card-one-details"/);
  assert.match(summary, /Reading &amp; notes/);
  assert.match(summary, /Show 1 more tags/);
  assert.doesNotMatch(summary, /remove-tag|data-action="delete"|data-panel="edit"/);
  assert.match(details, /role="tab"[^>]+>Context<[\s\S]+role="tab"[^>]+>AI explanation</);
  assert.match(details, /Here <mark>A &lt; B<\/mark> &amp; C &gt; D\./);
  assert.match(details, /class="action-menu" hidden>[\s\S]+>Edit<[\s\S]+>Add tag<[\s\S]+>Archive<[\s\S]+>Delete</);
  assert.match(details, /data-panel-id="add-tag" hidden>[\s\S]+data-action="remove-tag"/);
});

test("source context handles missing text and never turns saved markup into HTML", () => {
  const { context } = loadPopup();
  assert.equal(context.renderContext({ selectedText: "same", contextText: "same" }), "No surrounding text was saved.");
  assert.equal(context.renderContext({ selectedText: "other", contextText: "<script>" }), "&lt;script&gt;");
  const html = context.renderCard({ id: "unsafe", selectedText: "x", sourceUrl: "javascript:alert(1)", sourceTitle: "<img>" });
  assert.doesNotMatch(html, /href=|<img>/);
  assert.match(html, /&lt;img&gt;/);
});

test("the library filter includes tags beyond the per-card limit", () => {
  const { context, elements } = loadPopup();
  const tags = Array.from({ length: 14 }, (_, i) => "topic-" + i);
  vm.runInContext(`cards = ${JSON.stringify(tags.map(tag => ({ tags: [tag] })))}`, context);
  elements.get("#tag-manager").hidden = true;
  context.renderTagFilter();
  assert.match(elements.get("#tag-filter").innerHTML, /topic-13/);
  assert.equal(context.normalizeTags(tags).length, 12);
});
