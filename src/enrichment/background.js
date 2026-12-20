import { requestExplanation, setupIssue } from "./provider.js";

export function createEnrichmentRuntime({ getCards, getSettings, patchCard }) {
  const requests = new Map();
  return { enrichCard, clearExplanation, invalidateCard };

  function enrichCard(cardId) {
    if (requests.has(cardId)) return requests.get(cardId).promise;
    const request = { controller: new AbortController() };
    requests.set(cardId, request);
    request.promise = explain(cardId, request).finally(() => {
      if (requests.get(cardId) === request) requests.delete(cardId);
    });
    return request.promise;
  }

  function invalidateCard(card) {
    const request = requests.get(card.id);
    requests.delete(card.id);
    request?.controller.abort();
    return {
      ...card,
      ai: { status: "not_requested", summary: "", contextMeaning: "", examples: [], relatedTerms: [], error: "" }
    };
  }

  async function clearExplanation(cardId) {
    // Invalidate inside the write queue, including requests started while this write was waiting.
    const updated = await patchCard(cardId, invalidateCard);
    return updated ? { ok: true, card: updated } : { ok: false, error: "Card not found." };
  }

  async function explain(cardId, request) {
    const isCurrent = () => requests.get(cardId) === request;
    const cards = await getCards();
    const card = cards.find((candidate) => candidate.id === cardId);

    if (!card) {
      return { ok: false, error: "Card not found." };
    }

    const settings = await getSettings();
    const issue = setupIssue(settings, card);
    if (issue) {
      const { status, error } = issue;
      const updated = await patchCard(cardId, (currentCard) => isCurrent() && hasSameExplanationInput(currentCard, card) ? ({
        ...currentCard,
        ai: {
          ...currentCard.ai,
          status,
          error
        }
      }) : null);
      return { ok: false, card: updated, error };
    }

    const pending = await patchCard(cardId, (currentCard) => isCurrent() && hasSameExplanationInput(currentCard, card) ? ({
      ...currentCard,
      ai: {
        ...currentCard.ai,
        status: "pending",
        error: ""
      }
    }) : null);
    if (!pending || !isCurrent()) return { ok: false, error: "The explanation was canceled or the phrase changed." };

    try {
      const explanation = await requestExplanation(card, settings, { signal: request.controller.signal });
      const updated = await patchCard(cardId, (currentCard) => {
        if (!isCurrent() || currentCard.ai?.status !== "pending" || !hasSameExplanationInput(currentCard, card)) {
          return null;
        }

        return {
          ...currentCard,
          ai: {
            status: "enriched",
            summary: explanation.summary,
            contextMeaning: explanation.contextMeaning,
            examples: explanation.examples,
            relatedTerms: explanation.relatedTerms,
            error: ""
          }
        };
      });

      if (!updated) {
        return { ok: false, error: "The explanation was canceled or the phrase changed." };
      }
      return { ok: true, card: updated };
    } catch (error) {
      const updated = await patchCard(cardId, (currentCard) => {
        if (!isCurrent() || currentCard.ai?.status !== "pending" || !hasSameExplanationInput(currentCard, card)) {
          return null;
        }

        return {
          ...currentCard,
          ai: {
            ...currentCard.ai,
            status: "error",
            error: error instanceof Error ? error.message : "AI enrichment failed."
          }
        };
      });
      const errorMessage = updated?.ai?.error
        || (error instanceof Error ? error.message : "AI enrichment failed.");
      return { ok: false, card: updated, error: errorMessage };
    }
  }
}

function hasSameExplanationInput(left, right) {
  return cleanText(left?.selectedText) === cleanText(right?.selectedText)
    && cleanText(left?.contextText) === cleanText(right?.contextText);
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
