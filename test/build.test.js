const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { execFileSync } = require("node:child_process");

const projectRoot = path.resolve(__dirname, "..");
const packageScript = path.join(projectRoot, "scripts/package-extension.sh");

test("base, Nano and AI development packages enforce their capability boundaries", () => {
  execFileSync("sh", [packageScript, "base"], { cwd: projectRoot });
  execFileSync("sh", [packageScript, "ai-dev"], { cwd: projectRoot });

  execFileSync("sh", [packageScript, "nano"], { cwd: projectRoot });
  const nanoRoot = path.join(projectRoot, "dist/phraselet-nano");
  const nanoManifest = readJson(path.join(nanoRoot, "manifest.json"));
  const baseRoot = path.join(projectRoot, "dist/phraselet-base");
  const aiRoot = path.join(projectRoot, "dist/phraselet-ai-dev");
  const baseManifest = readJson(path.join(baseRoot, "manifest.json"));
  const aiManifest = readJson(path.join(aiRoot, "manifest.json"));
  const baseFeatures = read(path.join(baseRoot, "src/features.js"));
  const aiFeatures = read(path.join(aiRoot, "src/features.js"));
  const baseOptions = read(path.join(baseRoot, "options.html"));
  const baseOnboarding = read(path.join(baseRoot, "onboarding.html"));
  const basePopup = read(path.join(baseRoot, "popup.html"));
  const baseRuntimeSources = listFiles(path.join(baseRoot, "src"))
    .map(read)
    .join("\n");

  assert.equal(baseManifest.host_permissions, undefined);
  assert.equal(baseManifest.permissions.includes("clipboardWrite"), false);
  assert.match(baseFeatures, /aiEnrichment: false/);
  assert.equal(fs.existsSync(path.join(baseRoot, "src/enrichment")), false);
  assert.equal(fs.existsSync(path.join(baseRoot, "src/backup.js")), true);
  assert.equal(fs.existsSync(path.join(baseRoot, "src/library.js")), true);
  assert.doesNotMatch(baseOptions, /api-key|OpenAI|AI explanations/i);
  assert.doesNotMatch(baseOnboarding, /OpenAI|AI explanations/i);
  assert.match(basePopup, />Current</);
  assert.match(basePopup, />Archived</);
  assert.doesNotMatch(basePopup, />Known<|>Learning</);
  assert.doesNotMatch(
    baseRuntimeSources,
    /OpenAI|api\.openai\.com|gpt-4|sk-|AI explanations|Add an .* API key/i
  );

  assert.deepEqual(nanoManifest.permissions, baseManifest.permissions);
  assert.equal(nanoManifest.host_permissions, undefined);
  assert.equal(nanoManifest.optional_host_permissions, undefined);
  assert.equal(nanoManifest.version, readJson(path.join(projectRoot, "package.json")).version);
  assert.match(read(path.join(nanoRoot, "src/features.js")), /onDevice: true/);
  const nanoFiles = listFiles(path.join(nanoRoot, "src"));
  assert.doesNotMatch(nanoFiles.map(read).join("\n"), /openai|gpt-|api-key|apiKey|\bfetch\s*\(/i);
  assert.match(read(path.join(nanoRoot, "src/enrichment/provider.js")), /LanguageModel.create/);
  assert.equal(fs.existsSync(path.join(nanoRoot, "src/enrichment/openai.js")), false);
  assert.deepEqual(aiManifest.host_permissions, ["https://api.openai.com/*"]);
  assert.equal(fs.existsSync(path.join(aiRoot, "src/backup.js")), true);
  assert.equal(fs.existsSync(path.join(aiRoot, "src/library.js")), true);
  assert.match(aiFeatures, /aiEnrichment: true/);
  // Check the packaged imports. The background unit tests substitute this dependency.
  for (const [root, manifest] of [[baseRoot, baseManifest], [nanoRoot, nanoManifest], [aiRoot, aiManifest]]) {
    assert.equal(fs.existsSync(path.join(root, "eval")), false);
    assert.equal(fs.existsSync(path.join(root, "mcp")), false);
    assert.equal(fs.existsSync(path.join(root, ".env.eval")), false);
    for (const asset of ["icon.svg", "source-serif-4.woff2", "OFL.txt", ...Object.values(manifest.icons).map(file => path.basename(file))]) {
      assert.ok(fs.statSync(path.join(root, "assets", asset)).size > 0);
    }
    assert.equal(manifest.background.type, "module");
    const worker = read(path.join(root, manifest.background.service_worker));
    assert.match(worker, /import \{ createEnrichmentRuntime \} from "\.\/worker-enrichment\.js"/);
    assert.doesNotMatch(worker, /\bimport\s*\(/);
  }
  assert.match(read(path.join(aiRoot, "src/worker-enrichment.js")),
    /^export \{ createEnrichmentRuntime \} from "\.\/enrichment\/background\.js";\s*$/);
  assert.doesNotMatch(read(path.join(baseRoot, "src/worker-enrichment.js")), /\.\/enrichment\//);
  assert.equal(fs.existsSync(path.join(aiRoot, "src/enrichment/openai.js")), true);
  assert.equal(fs.existsSync(path.join(aiRoot, "src/enrichment/options.js")), true);
});

function read(filename) {
  return fs.readFileSync(filename, "utf8");
}

function readJson(filename) {
  return JSON.parse(read(filename));
}

function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(filename) : [filename];
  });
}
