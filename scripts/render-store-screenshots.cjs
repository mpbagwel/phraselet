// Optional tooling: npm install --no-save --package-lock=false playwright sharp
// Then: npx playwright install chromium && node scripts/render-store-screenshots.cjs
const { chromium } = require("playwright");
const sharp = require("sharp");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const assets = path.join(root, "store-assets");
const { execFileSync } = require("node:child_process");
const scenes = [
  ["explanation", "01-explanation", "explanation"],
  ["library", "02-library", "library"],
  ["capture", "03-capture", "capture"],
  ["bulk", "04-bulk-actions", "bulk-actions"],
  ["portability", "05-portability", "portability"]
];
const sceneCopy = {
  explanation: [
    "Save a phrase.<br><em>Let AI explain it.</em>",
    "We rarely remember an entire page. A few words can stay with us for years. Phraselet keeps the surrounding passage so AI can explain those words in context."
  ],
  library: ["Back to the<br><em>original passage.</em>", "Find a phrase by a word, a note or a tag. Read the lines around it and follow the link back to the source."],
  bulk: ["A reading list<br><em>of your own.</em>", "Group phrases by topic, copy a few lines for a draft or archive a whole project at once."],
  portability: ["Take your<br><em>words with you.</em>", "Bring your collection into a notes app with Markdown, open it in a spreadsheet with CSV or keep a restorable JSON backup."]
};

function fixtureCards(scene) {
  const entries = [
    ["in the offing", "", ["idioms", "sailing"], "A change in the weather"],
    ["The street went quiet one window at a time.", "A way to describe a city falling asleep.", ["writing"], "The night shift"],
    ["serendipity", "", ["vocabulary"], "The art of getting lost"],
    ["a fair wind", "", ["sailing"], "Notes from the coast"]
  ];
  const count = { explanation: 2, library: 3, bulk: 3, portability: 4 }[scene];
  return entries.slice(0, count).map(([selectedText, note, tags, sourceTitle], index) => ({
    id: `store-card-${index + 1}`,
    selectedText, note, tags, sourceTitle,
    sourceUrl: `https://example.org/notes/${index + 1}`,
    contextText: index ? "" : "A cold wind picked up. With a storm in the offing, we cut the trip short and headed back to shore.",
    ai: index ? undefined : {
      status: "enriched",
      contextMeaning: "Here, “in the offing” means likely to happen soon. The crew turns back because they expect a storm, even though it hasn’t arrived."
    },
    status: "current",
    createdAt: new Date(Date.UTC(2026, 7, 12 - index)).toISOString()
  }));
}

async function snapshotPopup(browser, scene) {
  const context = await browser.newContext({ viewport: { width: 430, height: 700 }, colorScheme: "light" });
  const errors = [];
  try {
    await context.addInitScript(({ cards }) => {
      const data = {
        "phraselet.cards": cards,
        "phraselet.settings": { localExplanations: true },
        "phraselet.backupReminder": {}
      };
      window.chrome = {
        storage: {
          local: {
            get: async keys => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map(key => [key, data[key]])),
            set: async values => Object.assign(data, values)
          },
          onChanged: { addListener() {} }
        },
        runtime: { openOptionsPage() {}, sendMessage: async () => ({ ok: true }) }
      };
    }, { cards: fixtureCards(scene) });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(pathToFileURL(path.join(root, "dist", "phraselet-nano", "popup.html")).href);
    await page.locator(".phrase-card").first().waitFor();
    if (scene === "library" || scene === "explanation") {
      await page.locator(".card-title").first().click();
      assert.equal(await page.locator(".source-context:visible mark").textContent(), "in the offing");
      if (scene === "explanation") {
        await page.getByRole("tab", { name: "AI explanation" }).click();
        assert.equal(await page.locator(".understanding-panel:visible h3").textContent(), "Possible meaning in context");
      }
    } else if (scene === "bulk") {
      await page.locator("#toggle-selection").click();
      for (const id of ["store-card-1", "store-card-2"]) {
        await page.locator(`input[data-action="select-card"][data-id="${id}"]`).check();
      }
      assert.equal(await page.locator("#bulk-selection-count").textContent(), "2 selected");
    } else {
      await page.locator("#library-actions").click();
      await page.locator("#export-cards").click();
      assert.equal(await page.locator(".export-scope").textContent(), "All cards, including archived");
    }
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.move(0, 0);
    assert.deepEqual(errors, []);
    // Preserve live control state in a standalone, script-free HTML preview.
    const markup = await page.evaluate(() => {
      for (const input of document.querySelectorAll("input")) {
        input.setAttribute("value", input.value);
        input.toggleAttribute("checked", input.checked);
      }
      for (const option of document.querySelectorAll("option")) option.toggleAttribute("selected", option.selected);
      const shell = document.createElement("section");
      shell.className = "popup-shell popup-mock";
      shell.innerHTML = document.body.innerHTML;
      for (const script of shell.querySelectorAll("script")) script.remove();
      for (const hidden of shell.querySelectorAll("[hidden], datalist")) hidden.remove();
      return shell.outerHTML;
    });
    const source = `<!doctype html>
<!-- Generated from popup.html and src/popup.js by scripts/render-store-screenshots.cjs. -->
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Phraselet ${scene} screenshot</title><link rel="stylesheet" href="../../src/shared.css"><link rel="stylesheet" href="store.css"></head>
  <body class="${scene}-demo">
    <main class="stage">
      <article class="page-copy">
        <span class="kicker">Phraselet</span>
        <h1>${sceneCopy[scene][0]}</h1>
        <p>${sceneCopy[scene][1]}</p>
        ${scene === "explanation" ? "<small>Illustrative AI response · English only on supported devices</small>" : ""}
      </article>
      <div class="popup-wrap">${markup}</div>
    </main>
  </body>
</html>
`;
    await fs.writeFile(path.join(assets, "source", `${scene}.html`), source.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n"));
  } finally {
    await context.close();
  }
}

async function renderIcons() {
  const vector = size => sharp(path.join(root, "assets", size === 16 ? "icon-16.svg" : "icon.svg")).resize(size);
  for (const size of [16, 32, 48, 128]) {
    await vector(size).png().toFile(path.join(root, "assets", `icon-${size}.png`));
  }
  await vector(96).extend({ top: 16, bottom: 16, left: 16, right: 16, background: "#00000000" })
    .png().toFile(path.join(assets, "upload", "store-icon-128x128.png"));
}

async function main() {
  await renderIcons();
  execFileSync("sh", ["scripts/package-extension.sh", "nano"], { cwd: root });
  const browser = await chromium.launch({ headless: true, args: ["--allow-file-access-from-files"] });
  try {
    for (const [scene] of scenes) {
      if (scene !== "capture") await snapshotPopup(browser, scene);
    }
    const page = await browser.newPage({ viewport: { width: 440, height: 280 }, colorScheme: "light" });
    await page.goto(pathToFileURL(path.join(assets, "source", "promo.html")).href);
    await page.evaluate(() => document.fonts.ready);
    const promo = await page.screenshot({ path: path.join(assets, "promo-440x280.png") });
    await sharp(promo).jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toFile(path.join(assets, "upload", "small-promo-440x280.jpg"));
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [scene, master, upload] of scenes) {
      await page.goto(pathToFileURL(path.join(assets, "source", `${scene}.html`)).href);
      if (scene === "capture") {
        // Use the shipping toast implementation, including its text and styling.
        const background = await fs.readFile(path.join(root, "src/background.js"), "utf8");
        const start = background.indexOf("function displayCaptureToast(");
        const end = background.indexOf("\nasync function enrichCard(", start);
        assert(start >= 0 && end > start, "Could not find capture toast implementation");
        await page.locator("#phraselet-toast-host").evaluateAll(elements => elements.forEach(element => element.remove()));
        await page.evaluate(`(() => { ${background.slice(start, end)}\ndisplayCaptureToast('Saved "' + document.querySelector('mark').textContent + '"', 'success'); })()`);
        const toast = await page.locator("#phraselet-toast-host").evaluate(host => {
          clearTimeout(host.__phraseletToastTimer);
          return `<div id="phraselet-toast-host"><template shadowrootmode="open">${host.shadowRoot.innerHTML}</template></div>`;
        });
        const sourcePath = path.join(assets, "source", "capture.html");
        const source = await fs.readFile(sourcePath, "utf8");
        await fs.writeFile(sourcePath, source.replace(/<!-- Capture toast start -->[\s\S]*?<!-- Capture toast end -->/, `<!-- Capture toast start -->\n      ${toast}\n      <!-- Capture toast end -->`));
        await page.goto(pathToFileURL(sourcePath).href);
      }
      await page.evaluate(() => document.fonts.ready);
      if (scene !== "capture") {
        const fits = await page.locator(".popup-mock").evaluate(popup =>
          popup.scrollWidth <= popup.clientWidth && popup.querySelector(".phrase-card:last-child .card-meta").getBoundingClientRect().bottom
            <= popup.parentElement.getBoundingClientRect().bottom);
        assert(fits, `${scene} clips the popup content`);
      }
      const png = await page.screenshot({ animations: "disabled", type: "png" });
      await fs.writeFile(path.join(assets, "screenshots", `${master}.png`), png);
      const jpg = await sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer();
      await fs.writeFile(path.join(assets, "upload", `${upload}-1280x800.jpg`), jpg);
      if (scene === "capture") await fs.writeFile(path.join(assets, "upload", "phraselet-capture.jpg"), jpg);
      for (const [buffer, format] of [[png, "png"], [jpg, "jpeg"]]) {
        const metadata = await sharp(buffer).metadata();
        assert.equal(metadata.width, 1280);
        assert.equal(metadata.height, 800);
        assert.equal(metadata.format, format);
        assert.equal(metadata.hasAlpha, false);
      }
      console.log(`Rendered ${upload}: 1280 × 800 PNG master and JPEG upload`);
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
