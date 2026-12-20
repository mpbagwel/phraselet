import assert from "node:assert/strict";
import test from "node:test";
import { availability, requestExplanation, setupIssue } from "../src/enrichment/nano/provider.js";

const enabled = { localExplanations: true };
const card = { selectedText: "bank", contextText: "They pulled the canoe onto the bank.", note: "private", sourceTitle: "private", sourceUrl: "private", tags: ["private"] };

function withModel(t, model) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "LanguageModel");
  Object.defineProperty(globalThis, "LanguageModel", { value: model, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "LanguageModel", previous);
    else delete globalThis.LanguageModel;
  });
}

test("Nano requires explicit opt-in and a separate passage before it accesses the model", async t => {
  let checks = 0;
  withModel(t, { availability() { checks++; } });
  for (const settings of [{}, { localExplanations: "false" }, { localExplanations: false }]) {
    await assert.rejects(requestExplanation(card, settings), /Settings/);
  }
  for (const contextText of ["", "  bank  "]) {
    const item = { ...card, contextText };
    assert.match(setupIssue(enabled, item).error, /Edit/);
    await assert.rejects(requestExplanation(item, enabled), /Edit/);
  }
  assert.equal(checks, 0);
});

test("unsupported and downloadable states do not start a model download or generation", async t => {
  const model = { create: t.mock.fn() };
  withModel(t, model);
  assert.equal(await availability(), "unavailable");
  for (const state of ["unavailable", "downloadable", "downloading"]) {
    model.availability = async () => state;
    await assert.rejects(requestExplanation(card, enabled), state === "unavailable" ? /unavailable/ : /Settings/);
  }
  assert.equal(model.create.mock.callCount(), 0);
});

test("Nano sees bounded phrase and passage only and releases the session", async t => {
  const destroy = t.mock.fn();
  let payload;
  withModel(t, {
    availability: async () => "available",
    async create({ initialPrompts }) {
      assert.equal(initialPrompts[0].role, "system");
      return { destroy, prompt: async text => { payload = JSON.parse(text); return "  The edge of a river.  "; } };
    }
  });
  const output = await requestExplanation({ ...card, selectedText: "a".repeat(600), contextText: "b".repeat(1400) }, enabled);
  assert.deepEqual(Object.keys(payload).sort(), ["passage", "phrase", "task"]);
  assert.equal(payload.phrase.length, 500);
  assert.equal(payload.passage.length, 1200);
  assert.doesNotMatch(JSON.stringify(payload), /private/);
  assert.equal(output.contextMeaning, "The edge of a river.");
  assert.equal(destroy.mock.callCount(), 1);
});

test("Nano rejects empty, truncated and late responses and cleans up after failures", async t => {
  const destroy = t.mock.fn();
  const controller = new AbortController();
  const session = { destroy };
  withModel(t, { availability: async () => "available", create: async () => session });
  for (const result of ["", "The phrase", null, "bad ".repeat(301) + "."]) {
    session.prompt = async () => result;
    await assert.rejects(requestExplanation(card, enabled), /incomplete/);
  }
  session.prompt = async () => { throw new Error("private"); };
  await assert.rejects(requestExplanation(card, enabled), /Chrome could not/);
  session.prompt = async () => { controller.abort(); return "A late answer."; };
  await assert.rejects(requestExplanation(card, enabled, { signal: controller.signal }), /canceled/);
  assert.equal(destroy.mock.callCount(), 6);
});
