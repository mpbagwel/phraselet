import { cases } from "./cases.mjs";
import { grades, languages, providers, queue, reviewed, runNano, runOpenAI, summarize } from "./compare.mjs";

const $ = id => document.getElementById(id);
const names = { nano: "Gemini Nano", openai: "OpenAI" };
const labels = { available: "Ready", unavailable: "Unavailable", downloadable: "Download needed", downloading: "Downloading" };
const config = await (await fetch("/config")).json();
const version = "phraselet-eval-v1";
const key = version + "-" + config.model;
let results = JSON.parse(localStorage.getItem(key) || "{}");
let index = 0;
let sample = null;
let controller;
let current;
let nanoState = "unavailable";

function save() {
  if (sample) return;
  try {
    localStorage.setItem(key, JSON.stringify(results));
  } catch {
    $("status").textContent = "Storage unavailable. Export JSON before closing.";
  }
}

function getRow(id) {
  return sample || (results[id] ??= { reversed: Math.random() < 0.5 });
}

function displayTime(ms) {
  return ms == null ? "—" : (ms / 1000).toFixed(2) + " s";
}

function showReport() {
  const info = summarize(results);
  $("paired").textContent = info.reviewed + " graded pairs · " + info.ties + " ties";
  $("count").textContent = info.reviewed + " / " + cases.length + " reviewed";
  $("progress").max = cases.length;
  $("progress").value = info.reviewed;
  const table = document.querySelector("tbody");
  table.replaceChildren();
  for (const p of providers) {
    const r = info[p];
    const tr = table.insertRow();
    for (const value of [names[p], r.completed, r.errors, displayTime(r.medianMs), r.passes, r.wins]) {
      tr.insertCell().textContent = value;
    }
  }
  $("export").disabled = $("clear").disabled = !!controller || !Object.keys(results).length;
  cases.forEach(({ id }, i) => {
    const button = document.querySelector("nav").children[i];
    button.setAttribute("aria-current", i === index && !sample);
    const row = results[id] || {};
    const count = providers.filter(p => row[p]?.output).length;
    button.lastChild.textContent = reviewed(row) ? "✓" : providers.some(p => row[p]?.error) ? "!" : count ? count + "/2" : "";
  });
}

function showAnswers() {
  const id = sample ? "sample" : cases[index].id;
  const row = sample || results[id] || {};
  $("answers").replaceChildren();
  const blind = sample || $("blind").checked;
  const order = row.reversed ? [...providers].reverse() : providers;
  order.forEach((p, i) => {
    const panel = $("answer").content.firstElementChild.cloneNode(true);
    const result = row[p];
    const title = "Answer " + (i ? "B" : "A") + (blind ? "" : " · " + names[p]);
    panel.querySelector("h3").textContent = title;
    if (!blind && result) panel.querySelector(".time").textContent = displayTime(result.ms);
    const body = panel.querySelector(".body");
    const waiting = blind && current?.item.id === id;
    if (waiting) {
      body.classList.add("empty");
      body.textContent = "Generating…";
    } else if (result?.output) {
      const { summary, contextMeaning, examples } = result.output;
      for (const [text, tag] of [[summary, "strong"], [contextMeaning, "span"], [examples[0], "em"]]) {
        if (!text) continue;
        const paragraph = document.createElement("p");
        paragraph.appendChild(document.createElement(tag)).textContent = text;
        body.append(paragraph);
      }
    } else {
      const pending = current?.item.id === id && current.provider === p;
      body.classList.add(result?.error && !pending ? "error" : "empty");
      body.textContent = pending ? "Generating…" : result?.error || "Awaiting a run";
    }
    const group = panel.querySelector(".grades");
    group.setAttribute("aria-label", "Grade " + title);
    for (const grade of grades) {
      const button = document.createElement("button");
      button.textContent = grade;
      button.disabled = waiting || !result?.output;
      button.setAttribute("aria-pressed", result?.grade === grade);
      button.onclick = () => {
        result.grade = result.grade === grade ? null : grade;
        for (const option of group.children) option.setAttribute("aria-pressed", result.grade === option.textContent);
        save();
        showReport();
      };
      group.append(button);
    }
    $("answers").append(panel);
  });
}

function pending(all) {
  return queue(all ? cases : [cases[index]], results, providers.filter(p => $(p).checked));
}

function controls() {
  $("nano").disabled = !!controller || nanoState !== "available";
  $("openai").disabled = !!controller || !config.openai;
  $("prepare").disabled = $("sample").disabled = !!controller;
  $("stop").hidden = !controller;
  $("run").disabled = !!controller || !pending(false).length;
  const count = pending(true).length;
  $("batch").disabled = !!controller || !count;
  $("batch").textContent = "Run missing" + (count ? " (" + count + ")" : "");
  showReport();
}

function render() {
  const item = cases[sample ? 0 : index];
  $("category").textContent = (sample ? "Sample" : "Case " + item.id) + " · " + item.category;
  $("phrase").textContent = item.selectedText;
  $("context").textContent = item.contextText || "No passage saved";
  $("target").textContent = item.target;
  $("notes").value = (sample || results[item.id])?.notes || "";
  $("prev").disabled = !!sample || index === 0;
  $("next").disabled = !!sample || index === cases.length - 1;
  $("sample").textContent = sample ? "Back to cases" : "Try a sample";
  $("sampleNote").hidden = !sample;
  for (const name of ["controls", "blindLabel", "report", "export"]) $(name).hidden = !!sample;
  showAnswers();
  controls();
}

function select(i) {
  sample = null;
  index = i;
  render();
  document.querySelector("nav").children[i].scrollIntoView({ block: "nearest", inline: "nearest" });
}

cases.forEach((item, i) => {
  const button = document.createElement("button");
  button.appendChild(document.createElement("small")).textContent = item.id;
  button.append(item.selectedText, document.createElement("b"));
  button.onclick = () => select(i);
  document.querySelector("nav").append(button);
});

$("prev").onclick = () => select(index - 1);
$("next").onclick = () => select(index + 1);
$("blind").onchange = showAnswers;
$("notes").oninput = () => {
  getRow(cases[index].id).notes = $("notes").value;
  save();
  showReport();
};
$("sample").onclick = () => {
  sample = sample ? null : {
    nano: { output: { summary: "The land along the edge of a river.", contextMeaning: "The group moved the canoe out of the water onto the shore before the storm.", examples: ["We sat on the bank and watched the boats."] } },
    openai: { output: { summary: "A business that holds money.", contextMeaning: "The group left the canoe at a financial institution to shelter from the storm.", examples: ["I opened an account at the bank."] } }
  };
  render();
};

async function run(all) {
  const jobs = pending(all);
  const paid = jobs.filter(job => job.provider === "openai").length;
  if (paid && !confirm("Send " + paid + " synthetic case(s) to OpenAI using " + config.model + "? API charges may apply.")) return;
  controller = new AbortController();
  const { signal } = controller;
  controls();
  let completed = 0;
  const failed = new Set();
  try {
    for (const job of jobs) {
      const { item, provider } = job;
      if (signal.aborted) break;
      if (failed.has(provider)) continue;
      current = job;
      const row = getRow(item.id);
      $("status").textContent = "Running case " + item.id + " · " + completed + " of " + jobs.length + " answered";
      showAnswers();
      const start = performance.now();
      try {
        const output = provider === "nano" ? await runNano(window.LanguageModel, item, signal) : await runOpenAI(item, signal);
        if (signal.aborted) break;
        row[provider] = { output, ms: Math.round(performance.now() - start), at: new Date().toISOString() };
        completed++;
      } catch (error) {
        if (signal.aborted) break;
        row[provider] = { error: error.message, at: new Date().toISOString() };
        // A broken configuration should not issue a whole batch of failing requests.
        failed.add(provider);
      }
      save();
      showReport();
    }
  } finally {
    controller = current = null;
    $("status").textContent = (signal.aborted ? "Stopped. " : "") + completed + " new answers." +
      (failed.size ? " Paused after error. Check cases marked ! and retry." : "");
    showAnswers();
    controls();
  }
}

$("run").onclick = () => run(false);
$("batch").onclick = () => run(true);
$("stop").onclick = () => controller.abort();
$("nano").onchange = $("openai").onchange = controls;
$("clear").onclick = () => {
  if (!confirm("Erase this evaluation’s answers, scores and notes from this browser?")) return;
  results = {};
  save();
  $("status").textContent = "";
  render();
};
$("export").onclick = () => {
  const report = {
    version, exported: new Date().toISOString(), browser: navigator.userAgent,
    models: { nano: "Chrome Gemini Nano", openai: config.model, reasoningEffort: "none" },
    summary: summarize(results), cases, results
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  a.download = version + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

async function checkNano() {
  try {
    nanoState = await window.LanguageModel.availability(languages);
  } catch {
    nanoState = "unavailable";
  }
  $("nanoState").textContent = labels[nanoState] || "Unavailable";
  $("nano").checked = nanoState === "available";
  $("prepare").hidden = !["downloadable", "downloading"].includes(nanoState);
  $("setup").open = !config.openai && nanoState !== "available";
  controls();
}

$("prepare").onclick = async () => {
  controller = new AbortController();
  controls();
  try {
    const session = await window.LanguageModel.create({
      ...languages, signal: controller.signal,
      monitor(monitor) {
        monitor.addEventListener("downloadprogress", e => {
          $("status").textContent = "Downloading Gemini Nano · " + Math.round(e.loaded * 100) + "%";
        });
      }
    });
    session.destroy();
    $("status").textContent = "";
  } catch (error) {
    $("status").textContent = error.message;
  } finally {
    controller = null;
    await checkNano();
  }
};
$("openaiState").textContent = config.openai ? config.model : "Key required";
$("model").textContent = config.model;
$("openai").checked = config.openai;
render();
await checkNano();
