export function applyEnrichmentOnboardingCopy() {
  document.querySelector("#onboarding-third-title").textContent = "Explore a phrase";
  document.querySelector("#onboarding-third-copy").textContent = "On supported devices, enable AI explanations.";
  document.querySelector("#privacy-copy").textContent = "Your library stays in Chrome on this device. Optional explanations use Gemini Nano locally, which Chrome might need to download.";
}
