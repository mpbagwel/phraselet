import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { cases } from "../eval/cases.mjs";
import { providers, queue, runNano, summarize } from "../eval/compare.mjs";
import { createEvalServer } from "../eval/server.mjs";
import { explanationPrompt, requestExplanation } from "../src/enrichment/openai.js";

const output = { summary: "A shore.", contextMeaning: "They pulled up onto land.", examples: [] };

test("the 32 cases have distinct IDs and prompts that exclude review guidance", () => {
  assert.equal(cases.length, 32);
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length);
  for (const item of cases) {
    const { input } = explanationPrompt(item);
    assert.ok(item.target && item.selectedText);
    assert.equal(JSON.stringify(input).includes(item.target), false);
    assert.equal(JSON.parse(input[1].content).phrase, item.selectedText);
  }
});

test("both providers use the same system instructions, passage, schema and normalization", async t => {
  let body;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    body = JSON.parse(options.body);
    return Response.json({ output_text: JSON.stringify(output) });
  });
  let destroyed = 0;
  const api = {
    async create({ initialPrompts }) {
      assert.deepEqual(initialPrompts, [body.input[0]]);
      return {
        async prompt(text, options) {
          assert.equal(text, body.input[1].content);
          assert.deepEqual(options.responseConstraint, body.text.format.schema);
          return JSON.stringify(output);
        },
        destroy() { destroyed++; }
      };
    }
  };
  for (const item of [cases[0], cases[4], cases[24]]) {
    const hosted = await requestExplanation(item, { apiKey: "fake", model: "gpt-6-luna", reasoningEffort: "none" });
    assert.equal(body.store, false);
    assert.deepEqual(body.reasoning, { effort: "none" });
    const local = await runNano(api, item, new AbortController().signal);
    assert.deepEqual(local, hosted);
    if (item !== cases[0]) assert.match(local.contextMeaning, /general explanation/);
  }
  assert.equal(destroyed, 3);
});

test("malformed Nano answers release the session and do not become scores", async () => {
  let destroyed = false;
  const api = { create: async () => ({ prompt: async () => "{}", destroy() { destroyed = true; } }) };
  await assert.rejects(runNano(api, cases[0], new AbortController().signal), /Invalid explanation/);
  assert.equal(destroyed, true);
});

test("resume only queues missing or failed answers for selected providers", () => {
  const items = cases.slice(0, 2);
  const results = { "01": { nano: { output }, openai: { error: "failed" } }, "02": { openai: { output } } };
  assert.deepEqual(queue(items, results, providers), [
    { item: items[0], provider: "openai" }, { item: items[1], provider: "nano" }
  ]);
  assert.deepEqual(queue(items, results, ["nano"]), [{ item: items[1], provider: "nano" }]);
});

test("only graded pairs count towards quality, while latency includes all successful runs", () => {
  const answer = (grade, ms) => ({ output, grade, ms });
  assert.equal(summarize({}).nano.medianMs, null);
  const summary = summarize({
    a: { nano: answer("Pass", 120), openai: answer("Needs edits", 10) },
    b: { nano: answer("Fail", 200), openai: answer("Fail", 100) },
    c: { nano: answer("Pass", 40), openai: { error: "timeout" } },
    d: { nano: answer(null, 80), openai: answer("Pass", 30) }
  });
  assert.deepEqual(summary, {
    reviewed: 2, ties: 1,
    nano: { completed: 4, errors: 0, medianMs: 100, passes: 1, wins: 1 },
    openai: { completed: 3, errors: 1, medianMs: 30, passes: 0, wins: 0 }
  });
});

test("the local server accepts only fixed same-origin cases and keeps the key server-side", async t => {
  let secret;
  const requests = [];
  const server = createEvalServer(() => secret, async (card, settings) => {
    requests.push({ card, settings });
    return output;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const headers = { origin, "x-phraselet-eval": "1" };
  const post = (path, h = headers) => fetch(origin + path, { method: "POST", headers: h, body: "untrusted" });
  assert.equal((await post("/explain/01")).status, 503);
  secret = "test-only";
  assert.deepEqual(await (await fetch(origin + "/config")).json(), { openai: true, model: "gpt-6-luna" });
  assert.equal((await fetch(origin + "/.env.eval")).status, 403);
  assert.equal((await post("/explain/01", { origin })).status, 403);
  assert.equal((await post("/explain/01", { ...headers, origin: "https://example.org" })).status, 403);
  assert.equal((await post("/explain/99")).status, 404);
  assert.deepEqual(await (await post("/explain/01")).json(), { output });
  assert.deepEqual(requests, [{
    card: { selectedText: cases[0].selectedText, contextText: cases[0].contextText },
    settings: { apiKey: secret, model: "gpt-6-luna", reasoningEffort: "none" }
  }]);
});
