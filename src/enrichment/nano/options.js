import { availability, languages } from "./provider.js";

export function mountEnrichmentOptions({ settings }) {
  const slot = document.querySelector("#enrichment-settings-slot");
  slot.innerHTML = `
    <div class="settings-section">
      <div class="section-heading">
        <div>
          <h2>On-device explanations</h2>
          <p>Use Chrome’s Gemini Nano to explain an English phrase in its saved context. Text stays on this device. AI can make mistakes.</p>
        </div>
      </div>
      <div class="field-group">
        <label for="local-explanations">AI explanation on saved cards</label>
        <select id="local-explanations" aria-describedby="model-state">
          <option value="off">Off</option>
          <option value="on" disabled>On, when I ask</option>
        </select>
        <p class="field-help" id="model-state" role="status">Checking availability…</p>
        <button type="button" class="secondary-button" id="prepare-model" hidden>Download Gemini Nano</button>
      </div>
    </div>
  `;
  const select = slot.querySelector("#local-explanations");
  const state = slot.querySelector("#model-state");
  const prepare = slot.querySelector("#prepare-model");
  select.value = settings.localExplanations === true ? "on" : "off";

  async function check() {
    const status = await availability();
    const ready = status === "available";
    const canDownload = status === "downloadable" || status === "downloading";
    select.options[1].disabled = !ready;
    prepare.hidden = !canDownload;
    prepare.textContent = status === "downloading" ? "Show download progress" : "Download Gemini Nano";
    state.textContent = ready
      ? "Gemini Nano is ready. Turning this off keeps saved explanations."
      : canDownload
        ? "Chrome needs a model download of several gigabytes. Keep this page open during setup."
        : "This browser or device doesn’t support on-device explanations. You can still use your library.";
  }

  prepare.addEventListener("click", async () => {
    prepare.disabled = true;
    state.textContent = "Preparing Gemini Nano…";
    try {
      const session = await globalThis.LanguageModel.create({
        ...languages,
        monitor(monitor) {
          monitor.addEventListener("downloadprogress", event => {
            state.textContent = "Downloading Gemini Nano · " + Math.round(event.loaded * 100) + "%";
          });
        }
      });
      session.destroy();
      await check();
    } catch {
      state.textContent = "Chrome could not finish the download. Check your connection and available storage, then retry.";
    } finally {
      prepare.disabled = false;
    }
  });
  check();
  return { values: () => ({ localExplanations: select.value === "on" }) };
}
