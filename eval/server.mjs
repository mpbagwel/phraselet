import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { pathToFileURL } from "node:url";
import { requestExplanation } from "../src/enrichment/openai.js";
import { cases } from "./cases.mjs";

const files = new Map([
  ["/", "index.html"], ["/app.mjs", "app.mjs"], ["/cases.mjs", "cases.mjs"],
  ["/compare.mjs", "compare.mjs"], ["/style.css", "style.css"],
  ["/icon.svg", "../assets/icon.svg"], ["/shared.css", "../src/shared.css"],
  ["/src/enrichment/openai.js", "../src/enrichment/openai.js"]
]);
const types = { html: "text/html", css: "text/css", svg: "image/svg+xml", js: "text/javascript", mjs: "text/javascript" };
const model = "gpt-6-luna";

async function readKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  try {
    const file = await readFile(new URL("../.env.eval", import.meta.url), "utf8");
    return parseEnv(file).OPENAI_API_KEY;
  } catch {
    return undefined;
  }
}

export function createEvalServer(getKey = readKey, explain = requestExplanation) {
  let busy = false;
  return createServer(async (req, res) => {
    const host = "127.0.0.1:" + req.socket.localPort;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
    res.setHeader("X-Content-Type-Options", "nosniff");
    function json(status, value) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    }
    if (req.headers.host !== host) return json(403, { error: "Invalid host" });
    if (req.method === "GET" && files.has(req.url)) {
      const file = files.get(req.url);
      try {
        const content = await readFile(new URL(file, import.meta.url));
        res.writeHead(200, { "Content-Type": types[file.split(".").at(-1)] + "; charset=utf-8" });
        return res.end(content);
      } catch {
        return json(500, { error: "Cannot load evaluation file" });
      }
    }
    if (req.method === "GET" && req.url === "/config") return json(200, { openai: Boolean(await getKey()), model });
    // Accept only a fixed fixture ID from our own page. Never proxy arbitrary input.
    if (req.method !== "POST" || req.headers.origin !== "http://" + host || req.headers["x-phraselet-eval"] !== "1") {
      return json(403, { error: "Local evaluation requests only" });
    }
    const item = cases.find(c => req.url === "/explain/" + c.id);
    if (!item) return json(404, { error: "Unknown case" });
    const apiKey = await getKey();
    if (!apiKey) return json(503, { error: "Set OPENAI_API_KEY in .env.eval and reload." });
    if (busy) return json(409, { error: "Another request is in progress." });
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    busy = true;
    try {
      const { selectedText, contextText } = item;
      const output = await explain({ selectedText, contextText }, { apiKey, model, reasoningEffort: "none" }, { signal: controller.signal });
      json(200, { output });
    } catch (error) {
      json(502, { error: error.message.replace("Check it in Settings.", "Check OPENAI_API_KEY.") });
    } finally {
      busy = false;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createEvalServer();
  server.listen(4317, "127.0.0.1", () => console.log("Phraselet evaluation  http://127.0.0.1:4317"));
}
