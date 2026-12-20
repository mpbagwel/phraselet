import { explanationPrompt, explanationSchema, parseExplanation } from "../src/enrichment/openai.js";

export const languages = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }]
};

export async function runNano(api, item, cancel) {
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(30000)]);
  const { input, hasContext } = explanationPrompt(item);
  // Never let a previous case become part of the next prompt.
  const session = await api.create({ ...languages, initialPrompts: [input[0]], signal });
  try {
    const text = await session.prompt(input[1].content, { responseConstraint: explanationSchema, signal });
    return parseExplanation(text, hasContext);
  } finally {
    session.destroy();
  }
}

export async function runOpenAI(item, signal) {
  const response = await fetch("/explain/" + item.id, {
    method: "POST", signal, headers: { "X-Phraselet-Eval": "1" }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data.output;
}

export const providers = ["nano", "openai"];
export const grades = ["Fail", "Needs edits", "Pass"];

export function reviewed(row) {
  return providers.every(p => row[p]?.output && grades.includes(row[p].grade));
}

export function queue(items, results, selected) {
  return items.flatMap(item => selected.filter(p => !results[item.id]?.[p]?.output)
    .map(provider => ({ item, provider })));
}

export function summarize(results) {
  const rows = Object.values(results);
  const pairs = rows.filter(reviewed);
  const summary = { reviewed: pairs.length, ties: pairs.filter(r => r.nano.grade === r.openai.grade).length };
  for (const p of providers) {
    const other = p === "nano" ? "openai" : "nano";
    const times = rows.filter(r => r[p]?.output).map(r => r[p].ms).sort((a, b) => a - b);
    const mid = Math.floor(times.length / 2);
    summary[p] = {
      completed: times.length,
      errors: rows.filter(r => r[p]?.error).length,
      medianMs: times.length ? Math.round((times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2) : null,
      passes: pairs.filter(r => r[p].grade === "Pass").length,
      wins: pairs.filter(r => grades.indexOf(r[p].grade) > grades.indexOf(r[other].grade)).length
    };
  }
  return summary;
}
