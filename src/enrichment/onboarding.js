export function applyEnrichmentOnboardingCopy() {
  document.querySelector("#onboarding-third-title").textContent = "Explain when you want";
  document.querySelector("#onboarding-third-copy").textContent = "Add your own OpenAI API key in Settings, then open a card’s Understand panel and choose Explain in context. Saving and editing never send a request. API usage may incur charges.";
  document.querySelector("#privacy-title").textContent = "Your data and AI";
  document.querySelector("#privacy-copy").textContent = "Saved cards, generated explanations, and your optional API key are stored in Chrome on this device. Only when you choose Explain in context or Explain again, the phrase and up to 1,200 characters of saved context are sent directly to OpenAI. Requests disable response storage for later retrieval; this is not a promise of zero provider retention. You can remove an explanation while keeping the original card.";
}
