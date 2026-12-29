import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createExportFile } from "../src/export.js";
import { MAX_IMPORT_FILE_BYTES } from "../src/library.js";
import example from "./example.json" with { type: "json" };

const server = join(import.meta.dirname, "server.mjs");

function temporaryExport(t, contents) {
  const dir = mkdtempSync(join(tmpdir(), "phraselet-mcp-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test selection.json");
  writeFileSync(file, contents);
  return file;
}

async function connect(t, file = join(import.meta.dirname, "example.json")) {
  const client = new Client({ name: "phraselet-tests", version: "1.0.0" });
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [server, file], cwd: tmpdir()
  }));
  return client;
}

async function call(client, name, args = {}) {
  const response = await client.callTool({ name, arguments: args });
  assert.ok(!response.isError, response.content[0].text);
  assert.deepEqual(JSON.parse(response.content[0].text), response.structuredContent);
  return response.structuredContent;
}

test("stdio exposes only four read-only tools and rejects invalid requests", async t => {
  const client = await connect(t);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    "get_phrase", "list_tags", "recent_phrases", "search_phrases"
  ]);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.openWorldHint, false);
  }
  for (const [name, args] of [
    ["save_phrase", { text: "new" }],
    ["search_phrases", {}],
    ["search_phrases", { query: "  " }],
    ["recent_phrases", { limit: 51 }],
    ["recent_phrases", { file: "another.json" }],
    ["list_tags", { offset: -1 }],
    ["get_phrase", { id: "missing" }]
  ]) {
    const response = await client.callTool({ name, arguments: args });
    assert.equal(response.isError, true, name);
  }
});

test("search finds context, typo and tag matches, then retrieves the selected passage", async t => {
  const client = await connect(t);
  for (const args of [{ query: "shore" }, { query: "offng" }, { tag: "writing", status: "current" }]) {
    const { phrases } = await call(client, "search_phrases", args);
    assert.deepEqual(phrases.map(card => card.id), ["storm"]);
    assert.ok(!("contextText" in phrases[0]));
    assert.ok(!("sourceUrl" in phrases[0]));
  }
  const card = await call(client, "get_phrase", { id: "storm" });
  assert.equal(card.contextText, example.cards[0].contextText);
  assert.equal(card.sourceUrl, example.cards[0].sourceUrl);
});

test("recent saves use dates, page consistently and include archived cards", async t => {
  const client = await connect(t);
  const first = await call(client, "recent_phrases", { limit: 2 });
  assert.deepEqual(first.phrases.map(card => card.id), ["deadline", "edit"]);
  assert.equal(first.total, 3);
  assert.equal(first.nextOffset, 2);
  const last = await call(client, "recent_phrases", { offset: first.nextOffset });
  assert.equal(last.phrases[0].id, "storm");
  assert.equal(last.nextOffset, null);
  const archived = await call(client, "list_tags", { status: "archived" });
  assert.deepEqual(archived.tags, [{ tag: "Writing", count: 1 }]);
});

test("a real JSON export stays unchanged and private fields never enter results or search", async t => {
  const { content } = createExportFile([
    {
      ...example.cards[0], note: "privatenote", ai: { summary: "privateexplanation" },
      sourceUrl: "https://user:password@example.org/water?token=secret#private",
      extra: "privateextra"
    },
    { ...example.cards[2], tags: ["writing"], contextText: "In the offing." }
  ], "json");
  const file = temporaryExport(t, content);
  const client = await connect(t, file);
  const card = await call(client, "get_phrase", { id: "storm" });
  assert.equal(card.sourceUrl, "https://example.org/water");
  assert.doesNotMatch(JSON.stringify(card), /private|password|secret|note|enrichment/);
  for (const query of ["privatenote", "privateexplanation", "privateextra"]) {
    assert.equal((await call(client, "search_phrases", { query })).total, 0);
  }
  const ranked = await call(client, "search_phrases", { query: "in the offing" });
  assert.deepEqual(ranked.phrases.map(item => item.id), ["storm", "edit"]);
  assert.equal((await call(client, "list_tags")).tags.length, 2);
  assert.equal(readFileSync(file, "utf8"), content);

  writeFileSync(file, createExportFile([example.cards[1]], "json").content);
  assert.equal((await call(client, "recent_phrases")).total, 2);
  const restarted = await connect(t, file);
  assert.equal((await call(restarted, "recent_phrases")).total, 1);
});

test("startup rejects bad exports without copying file contents to diagnostics or stdout", t => {
  const file = temporaryExport(t, "privatecontents");
  function reject(args, expected) {
    const run = spawnSync(process.execPath, [server, ...args], { encoding: "utf8", timeout: 5000 });
    assert.equal(run.status, 1);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, expected);
    assert.doesNotMatch(run.stderr, /privatecontents/);
  }
  reject([], /Usage/);
  reject([file], /Invalid JSON/);
  writeFileSync(file, JSON.stringify({ ...example, schemaVersion: 999 }));
  reject([file], /not supported/);
  writeFileSync(file, JSON.stringify({ ...example, cards: [{ selectedText: "privatecontents" }] }));
  reject([file], /valid saved date/);
  truncateSync(file, MAX_IMPORT_FILE_BYTES + 1);
  reject([file], /32 MiB/);
});
