import { FEATURES } from "./features.js";
import { createEnrichmentRuntime } from "./worker-enrichment.js";
import { MAX_LIBRARY_BYTES, MAX_LIBRARY_CARDS, MAX_IMPORT_FILE_BYTES, prepareImportedCards, mergeImportedCards } from "./library.js";

const MENU_ID = "phraselet-save-selection";
const CARDS_KEY = "phraselet.cards";
const SETTINGS_KEY = "phraselet.settings";
const ONBOARDING_KEY = "phraselet.onboarding";
const LEGACY_CARDS_KEY = "pausemark.cards";
const LEGACY_SETTINGS_KEY = "pausemark.settings";
const LEGACY_ONBOARDING_KEY = "pausemark.onboarding";
const MAX_PHRASE_LENGTH = 500;
const MAX_CONTEXT_LENGTH = 1200;
const MAX_TITLE_LENGTH = 300;
const MAX_URL_LENGTH = 2048;
let cardsMutationQueue = Promise.resolve();
const storageMigrationPromise = migrateLegacyStorage();
const enrichmentRuntime = createEnrichmentRuntime({ getCards, getSettings, patchCard });

chrome.storage.local.setAccessLevel({
  accessLevel: "TRUSTED_CONTEXTS"
}).catch(() => undefined);

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Save to Phraselet",
    contexts: ["selection"]
  });

  if (details.reason === "install") {
    chrome.tabs.create({
      url: chrome.runtime.getURL("onboarding.html")
    }).catch(() => undefined);
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) {
    return;
  }

  saveSelectionWithFeedback(tab.id, {
    selectedText: info.selectionText ?? "",
    sourceTitle: tab.title ?? "",
    sourceUrl: tab.url ?? "",
    windowId: tab.windowId,
    frameId: info.frameId
  });
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "save-selected-snippet") {
    return;
  }

  handleShortcutCapture(tab);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "PHRASELET_SAVE_ACTIVE_SELECTION") {
    respondToMessage(handlePopupCapture(), sendResponse);
    return true;
  }

  if (FEATURES.aiEnrichment && message?.type === "PHRASELET_ENRICH_CARD") {
    respondToMessage(enrichCard(message.cardId), sendResponse);
    return true;
  }

  if (FEATURES.aiEnrichment && message?.type === "PHRASELET_CLEAR_EXPLANATION") {
    respondToMessage(enrichmentRuntime.clearExplanation(message.cardId), sendResponse);
    return true;
  }

  if (message?.type === "PHRASELET_BULK_UPDATE_CARDS") {
    respondToMessage(bulkUpdateCards(message), sendResponse);
    return true;
  }

  if (message?.type === "PHRASELET_UPDATE_CARD") {
    respondToMessage(updateCard(message), sendResponse);
    return true;
  }

  if (message?.type === "PHRASELET_UPDATE_TAG") {
    respondToMessage(updateTag(message), sendResponse);
    return true;
  }

  if (message?.type === "PHRASELET_IMPORT_CARDS") {
    respondToMessage(importCards(message.payload), sendResponse);
    return true;
  }

  return false;
});

function respondToMessage(operation, sendResponse) {
  operation
    .then(sendResponse)
    .catch((error) => sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : "Phraselet could not complete that action."
    }));
}

async function handlePopupCapture() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return { ok: false, error: "No active tab found." };
  }

  return saveSelectionFromTab(tab.id, {
    sourceTitle: tab.title ?? "",
    sourceUrl: tab.url ?? ""
  });
}

async function handleShortcutCapture(commandTab) {
  const tab = commandTab?.id
    ? commandTab
    : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

  if (!tab?.id) {
    await setBadge("!");
    return;
  }

  await saveSelectionWithFeedback(tab.id, {
    sourceTitle: tab.title ?? "",
    sourceUrl: tab.url ?? "",
    windowId: tab.windowId
  });
}

async function saveSelectionWithFeedback(tabId, fallback) {
  const result = await saveSelectionFromTab(tabId, fallback);

  if (!result.ok) {
    await showCaptureToast(tabId, result, fallback.frameId);
    await setBadge("!");
    return result;
  }

  const settings = await getSettings();
  const openedPopup = settings.afterSave === "open_popup"
    && await openPhraseletPopup(fallback.windowId);

  if (!openedPopup) {
    await showCaptureToast(tabId, result, fallback.frameId);
  }

  return result;
}

async function openPhraseletPopup(windowId) {
  if (typeof chrome.action.openPopup !== "function") {
    return false;
  }

  try {
    if (Number.isInteger(windowId)) {
      await chrome.action.openPopup({ windowId });
    } else {
      await chrome.action.openPopup();
    }
    return true;
  } catch {
    return false;
  }
}

async function saveSelectionFromTab(tabId, fallback) {
  const payload = await getSelectionPayload(tabId, fallback);
  const fullSelection = cleanText(payload.selectedText);
  const selectionTruncated = Boolean(payload.selectionTruncated)
    || fullSelection.length > MAX_PHRASE_LENGTH;
  const selectedText = truncatePhrase(fullSelection, MAX_PHRASE_LENGTH);

  if (!selectedText) {
    return { ok: false, error: "Select some text on the page first." };
  }

  const sourceTitle = cleanText(payload.sourceTitle || fallback.sourceTitle).slice(0, MAX_TITLE_LENGTH);
  const sourceUrl = cleanText(payload.sourceUrl || fallback.sourceUrl).slice(0, MAX_URL_LENGTH);
  const contextText = cleanText(payload.contextText).slice(0, MAX_CONTEXT_LENGTH);
  const result = await mutateCards((cards) => {
    const existingCard = cards.find((card) => (
      cardIdentity(card.selectedText, card.sourceUrl) === cardIdentity(selectedText, sourceUrl)
    ));
    let card = existingCard ? {
      ...existingCard,
      contextText: contextText || existingCard.contextText || "",
      sourceTitle: sourceTitle || existingCard.sourceTitle || "",
      sourceUrl: sourceUrl || existingCard.sourceUrl || ""
    } : {
      id: crypto.randomUUID(),
      selectedText,
      contextText,
      sourceTitle,
      sourceUrl,
      createdAt: new Date().toISOString(),
      status: "current",
      note: "",
      tags: [],
      ai: {
        status: "not_requested",
        summary: "",
        contextMeaning: "",
        examples: [],
        relatedTerms: [],
        error: ""
      }
    };
    if (enrichmentRuntime && existingCard && card.contextText !== existingCard.contextText) {
      card = enrichmentRuntime.invalidateCard(card);
    }

    return {
      cards: [card, ...cards.filter((candidate) => candidate.id !== card.id)],
      value: {
        ok: true,
        duplicate: Boolean(existingCard),
        truncated: selectionTruncated,
        cardId: card.id,
        selectedText: truncateText(selectedText, 80)
      }
    };
  });

  await setBadge("1");
  return result;
}

async function showCaptureToast(tabId, result, frameId) {
  const message = result.ok && result.truncated
    ? `${result.duplicate ? "Already saved" : "Saved"} a shortened selection (${MAX_PHRASE_LENGTH}-character limit).`
    : result.ok
      ? `${result.duplicate ? "Already saved" : "Saved"} "${result.selectedText}"`
    : result.error;

  try {
    const target = Number.isInteger(frameId)
      ? { tabId, frameIds: [frameId] }
      : { tabId };
    await chrome.scripting.executeScript({
      target,
      func: displayCaptureToast,
      args: [message, result.ok ? "success" : "error"]
    });
  } catch {
    // Some browser and extension pages do not allow script injection.
  }
}

async function getSelectionPayload(tabId, fallback) {
  const injectedPayload = await getInjectedSelectionPayload(tabId, fallback.frameId);
  if (cleanText(injectedPayload?.selectedText)) {
    return {
      ...fallback,
      ...injectedPayload,
      selectedText: cleanText(fallback.selectedText) || injectedPayload.selectedText
    };
  }

  return fallback;
}

async function getInjectedSelectionPayload(tabId, frameId) {
  if (!chrome.scripting?.executeScript) {
    return null;
  }

  try {
    const target = Number.isInteger(frameId)
      ? { tabId, frameIds: [frameId] }
      : { tabId, allFrames: true };
    const injections = await chrome.scripting.executeScript({
      target,
      func: readSelectionFromPage
    });
    return injections
      .map((injection) => injection?.result)
      .find((payload) => cleanText(payload?.selectedText)) || null;
  } catch {
    // Script injection is unavailable on browser pages and other protected URLs.
    return null;
  }
}

function readSelectionFromPage() {
  const normalize = (value, maxLength) => String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
  const selectionDetails = (value) => {
    const fullText = normalize(value, Number.MAX_SAFE_INTEGER);
    return {
      selectedText: shortenAtWord(fullText, 500),
      selectionTruncated: fullText.length > 500
    };
  };
  const element = document.activeElement;
  const isTextControl = element instanceof HTMLTextAreaElement
    || element instanceof HTMLInputElement && /^(search|tel|text|url)$/i.test(element.type);

  if (isTextControl) {
    try {
      const { selectionStart, selectionEnd } = element;
      if (typeof selectionStart === "number" && typeof selectionEnd === "number" && selectionStart !== selectionEnd) {
        const contextStart = Math.max(0, selectionStart - 600);
        const contextEnd = Math.min(element.value.length, selectionEnd + 600);
        return {
          ...selectionDetails(element.value.slice(selectionStart, selectionEnd)),
          contextText: normalize(element.value.slice(contextStart, contextEnd), 1200),
          sourceTitle: normalize(document.title, 300),
          sourceUrl: normalize(location.href, 2048)
        };
      }
    } catch {
      // Some input types do not expose their selection range.
    }
  }

  const selection = window.getSelection();
  const { selectedText, selectionTruncated } = selectionDetails(selection?.toString());
  let contextText = "";

  if (selectedText && selection?.rangeCount) {
    const node = selection.getRangeAt(0).commonAncestorContainer;
    const selectionElement = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const block = selectionElement?.closest("p, li, blockquote, article, section, main, div");
    contextText = selectionWindow(normalize(block?.innerText || block?.textContent, 100000), selectedText);
  }

  return {
    selectedText,
    selectionTruncated,
    contextText,
    sourceTitle: normalize(document.title, 300),
    sourceUrl: normalize(location.href, 2048)
  };

  function selectionWindow(text, phrase) {
    if (!text || !phrase) {
      return "";
    }
    const index = text.toLowerCase().indexOf(phrase.toLowerCase());
    if (index === -1) {
      return text.slice(0, 1200);
    }
    const start = Math.max(0, index - 500);
    const end = Math.min(text.length, index + phrase.length + 500);
    return text.slice(start, end);
  }

  function shortenAtWord(text, maxLength) {
    if (text.length <= maxLength) {
      return text;
    }
    const candidate = text.slice(0, maxLength);
    const lastSpace = candidate.lastIndexOf(" ");
    return lastSpace >= Math.floor(maxLength * 0.8)
      ? candidate.slice(0, lastSpace)
      : candidate;
  }
}

function displayCaptureToast(message, tone) {
  const hostId = "phraselet-toast-host";
  let host = document.getElementById(hostId);

  if (!host) {
    host = document.createElement("div");
    host.id = hostId;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        [data-toast] {
          position: fixed;
          right: 18px;
          bottom: 18px;
          z-index: 2147483647;
          max-width: min(360px, calc(100vw - 36px));
          padding: 11px 13px;
          border-radius: 8px;
          box-shadow: 0 10px 30px rgb(23 32 38 / 22%);
          color: #fff;
          font: 13px/1.35 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          opacity: 0;
          overflow-wrap: anywhere;
          pointer-events: none;
          transform: translateY(8px);
          transition: opacity 150ms ease, transform 150ms ease;
        }
        [data-toast][data-tone="success"] { background: #305a73; }
        [data-toast][data-tone="error"] { background: #a43d3d; }
        [data-toast][data-visible="true"] { opacity: 1; transform: translateY(0); }
      </style>
      <div data-toast data-tone="success" data-visible="false" role="status" aria-live="polite"></div>
    `;
    document.documentElement.append(host);
  }

  const toast = host.shadowRoot.querySelector("[data-toast]");
  toast.textContent = String(message ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!]+$/u, "")
    .slice(0, 300);
  toast.dataset.tone = tone === "error" ? "error" : "success";
  toast.dataset.visible = "true";

  clearTimeout(host.__phraseletToastTimer);
  host.__phraseletToastTimer = setTimeout(() => {
    toast.dataset.visible = "false";
  }, 2200);
}

async function enrichCard(cardId) {
  return enrichmentRuntime
    ? enrichmentRuntime.enrichCard(cardId)
    : { ok: false, error: "Explanations are not available in this build." };
}

async function bulkUpdateCards(message) {
  const cardIds = Array.isArray(message.cardIds)
    ? [...new Set(message.cardIds.map(cleanText).filter(Boolean))]
    : [];
  const operation = message.operation;

  if (!cardIds.length) {
    return { ok: false, error: "Select at least one card." };
  }

  if (!["add_tag", "remove_tag", "update_tags", "archive", "restore", "delete"].includes(operation)) {
    return { ok: false, error: "That bulk action is not supported." };
  }

  const tag = cleanText(message.tag).slice(0, 40);
  if (["add_tag", "remove_tag"].includes(operation) && !tag) {
    return { ok: false, error: "Enter a tag name." };
  }

  const normalizeTagChanges = (values) => [...new Map(values.map((value) => {
    const label = cleanText(value).slice(0, 40);
    return [label.toLowerCase(), label];
  }).filter(([key]) => key)).values()];
  if (operation === "update_tags" && (!Array.isArray(message.addTags) || !Array.isArray(message.removeTags))) {
    return { ok: false, error: "Choose the tags to add or remove." };
  }
  const additions = operation === "update_tags" ? normalizeTagChanges(message.addTags) : [];
  const removalKeys = new Set(operation === "update_tags" ? normalizeTagChanges(message.removeTags).map((value) => value.toLowerCase()) : []);
  if (additions.length > 12) return { ok: false, error: "A card can have up to 12 tags." };
  if (additions.some((value) => removalKeys.has(value.toLowerCase()))) {
    return { ok: false, error: "A tag cannot be added and removed at the same time." };
  }

  return mutateCards((cards) => {
    const selectedIds = new Set(cardIds);
    let changed = 0;
    let nextCards;

    if (operation === "delete") {
      nextCards = cards.filter((card) => {
        const shouldDelete = selectedIds.has(card.id);
        if (shouldDelete) {
          changed += 1;
        }
        return !shouldDelete;
      });
    } else {
      nextCards = cards.map((card) => {
        if (!selectedIds.has(card.id)) {
          return card;
        }

        if (operation === "archive" || operation === "restore") {
          const status = operation === "archive" ? "archived" : "current";
          if (normalizeCardStatus(card.status) === status) {
            return card;
          }
          changed += 1;
          return { ...card, status };
        }

        const tags = normalizeCardTags(card.tags);
        if (operation === "update_tags") {
          const nextTags = tags.filter((value) => !removalKeys.has(value.toLowerCase()));
          additions.forEach((value) => {
            if (!nextTags.some((candidate) => candidate.toLowerCase() === value.toLowerCase())) nextTags.push(value);
          });
          // Throw before the queued mutation writes anything, so Apply is atomic.
          if (nextTags.length > 12) throw new Error("A card can have up to 12 tags. Remove a tag before adding another.");
          if (JSON.stringify(tags) === JSON.stringify(nextTags)) return card;
          changed += 1;
          return { ...card, tags: nextTags };
        }
        const tagKey = tag.toLowerCase();
        const hasTag = tags.some((candidate) => candidate.toLowerCase() === tagKey);

        if (operation === "add_tag") {
          if (hasTag || tags.length >= 12) {
            return card;
          }
          changed += 1;
          return { ...card, tags: [...tags, tag] };
        }

        if (!hasTag) {
          return card;
        }
        changed += 1;
        return {
          ...card,
          tags: tags.filter((candidate) => candidate.toLowerCase() !== tagKey)
        };
      });
    }

    return {
      cards: nextCards,
      value: { ok: true, changed, requested: cardIds.length }
    };
  });
}

function normalizeCardTags(tags) {
  if (!Array.isArray(tags)) {
    return [];
  }

  const seen = new Set();
  return tags.map((tag) => cleanText(tag).slice(0, 40)).filter((tag) => {
    const key = tag.toLowerCase();
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  }).slice(0, 12);
}

async function getCards() {
  await storageMigrationPromise;
  const result = await chrome.storage.local.get(CARDS_KEY);
  return Array.isArray(result[CARDS_KEY]) ? result[CARDS_KEY] : [];
}

async function migrateLegacyStorage() {
  const [cards, settings, onboarding] = await Promise.all([
    chrome.storage.local.get([CARDS_KEY, LEGACY_CARDS_KEY]),
    chrome.storage.local.get([SETTINGS_KEY, LEGACY_SETTINGS_KEY]),
    chrome.storage.local.get([ONBOARDING_KEY, LEGACY_ONBOARDING_KEY])
  ]);
  const updates = {};

  if (cards[CARDS_KEY] === undefined && cards[LEGACY_CARDS_KEY] !== undefined) {
    updates[CARDS_KEY] = cards[LEGACY_CARDS_KEY];
  }
  if (settings[SETTINGS_KEY] === undefined && settings[LEGACY_SETTINGS_KEY] !== undefined) {
    updates[SETTINGS_KEY] = settings[LEGACY_SETTINGS_KEY];
  }
  if (onboarding[ONBOARDING_KEY] === undefined && onboarding[LEGACY_ONBOARDING_KEY] !== undefined) {
    updates[ONBOARDING_KEY] = onboarding[LEGACY_ONBOARDING_KEY];
  }

  const currentCards = updates[CARDS_KEY] ?? cards[CARDS_KEY];
  if (Array.isArray(currentCards)) {
    // A request cannot survive a service worker restart. Let the user retry it.
    const normalizedCards = currentCards.map((card) => {
      const status = normalizeCardStatus(card?.status);
      if (FEATURES.onDevice && card?.ai?.status === "pending") {
        return { ...card, status, ai: { ...card.ai, status: "error", error: "Explanation interrupted. Try again." } };
      }
      return status === card?.status ? card : { ...card, status };
    });
    if (normalizedCards.some((card, index) => card !== currentCards[index])) {
      updates[CARDS_KEY] = normalizedCards;
    }
  }

  if (!FEATURES.aiEnrichment) {
    const currentSettings = updates[SETTINGS_KEY] ?? settings[SETTINGS_KEY];
    if (currentSettings && typeof currentSettings === "object") {
      updates[SETTINGS_KEY] = ["confirmation", "open_popup"].includes(currentSettings.afterSave)
        ? { afterSave: currentSettings.afterSave }
        : {};
    }
  }

  if (Object.keys(updates).length) {
    await chrome.storage.local.set(updates);
  }
  await chrome.storage.local.remove([
    LEGACY_CARDS_KEY,
    LEGACY_SETTINGS_KEY,
    LEGACY_ONBOARDING_KEY
  ]);
}

async function updateCard({ cardId, changes }) {
  const limits = { selectedText: MAX_PHRASE_LENGTH, contextText: 3000, sourceTitle: MAX_TITLE_LENGTH, note: 2000 };
  const patch = {};
  for (const [field, limit] of Object.entries(limits)) {
    if (changes && Object.hasOwn(changes, field)) {
      patch[field] = field === "note"
        ? String(changes[field] ?? "").replace(/\r\n?/g, "\n").trim().slice(0, limit)
        : cleanText(changes[field]).slice(0, limit);
    }
  }
  if (Object.hasOwn(patch, "selectedText") && !patch.selectedText) {
    throw new Error("Saved text cannot be empty");
  }
  return mutateCards((cards) => {
    const existing = cards.find((card) => card.id === cardId);
    if (!existing) {
      throw new Error("This card was deleted — reopen the library to refresh");
    }
    let updated = { ...existing, ...patch };
    if (cards.some((card) => card.id !== cardId
      && cardIdentity(card.selectedText, card.sourceUrl) === cardIdentity(updated.selectedText, updated.sourceUrl))) {
      throw new Error("That text is already saved from this page");
    }
    if (enrichmentRuntime && (cleanText(updated.selectedText) !== cleanText(existing.selectedText)
      || cleanText(updated.contextText) !== cleanText(existing.contextText))) {
      updated = enrichmentRuntime.invalidateCard(updated);
    }
    return {
      cards: [updated, ...cards.filter((card) => card.id !== cardId)],
      value: { ok: true }
    };
  });
}

async function updateTag({ tag, replacement }) {
  const currentTag = cleanText(tag).slice(0, 40).toLowerCase();
  const nextTag = replacement === null ? null : cleanText(replacement).slice(0, 40);
  if (!currentTag || nextTag === "") {
    throw new Error("Enter a tag name");
  }
  return mutateCards((cards) => ({
    cards: cards.map((card) => ({
      ...card,
      tags: normalizeCardTags(normalizeCardTags(card.tags).flatMap((value) => (
        value.toLowerCase() !== currentTag ? [value] : nextTag === null ? [] : [nextTag]
      )))
    })),
    value: { ok: true }
  }));
}

async function importCards(payload) {
  if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error("That file is larger than the 32 MB import limit");
  }
  const importedCards = prepareImportedCards(payload);
  // Merge only after earlier writes finish, against the latest stored library.
  return mutateCards((cards) => {
    const result = mergeImportedCards(importedCards, cards);
    return { cards: result.cards, value: { ok: true, added: result.added, updated: result.updated } };
  });
}

function patchCard(cardId, updater) {
  return mutateCards((cards) => {
    const cardIndex = cards.findIndex((card) => card.id === cardId);
    if (cardIndex === -1) {
      return { cards, value: null };
    }

    const updatedCard = updater(cards[cardIndex]);
    if (!updatedCard) {
      return { cards, value: null };
    }

    const nextCards = [...cards];
    nextCards[cardIndex] = updatedCard;
    return { cards: nextCards, value: updatedCard };
  });
}

function mutateCards(mutator) {
  const mutation = cardsMutationQueue.then(async () => {
    const cards = await getCards();
    const { cards: nextCards, value } = mutator(cards);
    assertLibraryWithinLimits(nextCards, cards);
    await chrome.storage.local.set({ [CARDS_KEY]: nextCards });
    return value;
  });

  cardsMutationQueue = mutation.catch(() => undefined);
  return mutation;
}

function assertLibraryWithinLimits(nextCards, currentCards) {
  if (nextCards.length > MAX_LIBRARY_CARDS && nextCards.length >= currentCards.length) {
    throw new Error(`Phraselet can store up to ${MAX_LIBRARY_CARDS} cards.`);
  }

  const nextBytes = new TextEncoder().encode(JSON.stringify(nextCards)).byteLength;
  const currentBytes = new TextEncoder().encode(JSON.stringify(currentCards)).byteLength;
  if (nextBytes > MAX_LIBRARY_BYTES && nextBytes >= currentBytes) {
    throw new Error("Phraselet's local library is full. Export or delete cards before adding more.");
  }
}

async function getSettings() {
  await storageMigrationPromise;
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return {
    afterSave: "confirmation",
    ...result[SETTINGS_KEY]
  };
}

async function setBadge(text) {
  await chrome.action.setBadgeBackgroundColor({ color: "#305a73" });
  await chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 1800);
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function normalizeCardStatus(status) {
  return status === "archived" || status === "known" ? "archived" : "current";
}

function truncateText(value, maxLength) {
  const text = cleanText(value);

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength - 3)}...`;
}

function truncatePhrase(value, maxLength) {
  const text = cleanText(value);
  if (text.length <= maxLength) {
    return text;
  }

  const candidate = text.slice(0, maxLength);
  const lastSpace = candidate.lastIndexOf(" ");
  return lastSpace >= Math.floor(maxLength * 0.8)
    ? candidate.slice(0, lastSpace)
    : candidate;
}

function cardIdentity(selectedText, sourceUrl) {
  return `${cleanText(selectedText).toLowerCase()}\n${canonicalizeUrl(sourceUrl)}`;
}

function canonicalizeUrl(value) {
  const sourceUrl = cleanText(value);

  try {
    const url = new URL(sourceUrl);
    url.hash = "";
    return url.toString();
  } catch {
    return sourceUrl;
  }
}
