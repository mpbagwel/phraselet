export function applyEnrichmentOnboardingCopy() {
  document.querySelector("#onboarding-third-title").textContent = "Explore a phrase";
  document.querySelector("#onboarding-third-copy").textContent = "On supported devices, turn on on-device explanations in Settings. Expand a saved English phrase with context, open AI explanation, then choose Explain in context.";
  document.querySelector("#privacy-copy").textContent = "Your library stays in Chrome on this device. Optional explanations use Gemini Nano locally. Chrome may need to download the model. Phraselet never sends your phrases or context to a server.";
}
