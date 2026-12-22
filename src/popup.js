import { FEATURES } from "./features.js";
import {
  createExportFile,
  createPlainTextExport
} from "./export.js";
import {
  createBackupState,
  createSnoozedBackupState,
  shouldShowBackupReminder
} from "./backup.js";
import { rankCards } from "./search.js";
import { MAX_IMPORT_FILE_BYTES } from "./library.js";
import { initTooltips } from "./tooltips.js";

const CARDS_KEY = "phraselet.cards";
const SETTINGS_KEY = "phraselet.settings";
const BACKUP_REMINDER_KEY = "phraselet.backupReminder";
const MAX_PHRASE_LENGTH = 500;
const STATUS_LABELS = {
  pending: "Thinking",
  needs_api_key: "Needs key",
  error: "Error"
};

const cardsEl = document.querySelector("#cards");
const countEl = document.querySelector("#card-count");
const searchEl = document.querySelector("#search");
const tagFilterEl = document.querySelector("#tag-filter");
const viewFilterEl = document.querySelector("#view-filter");
const tagSuggestionsEl = document.querySelector("#tag-suggestions");
const manageTagEl = document.querySelector("#manage-tag");
const tagManagerEl = document.querySelector("#tag-manager");
const tagManagerFormEl = document.querySelector("#tag-manager-form");
const tagNameEl = document.querySelector("#tag-name");
const deleteTagEl = document.querySelector("#delete-tag");
const saveSelectionEl = document.querySelector("#save-selection");
const captureLabelEl = document.querySelector("#save-selection span");
const captureLabel = captureLabelEl.textContent;
const optionsEl = document.querySelector("#open-options");
const exportCardsEl = document.querySelector("#export-cards");
const libraryActionsEl = document.querySelector("#library-actions");
const libraryMenuEl = document.querySelector("#library-menu");
const exportMenuEl = document.querySelector("#export-menu");
const importCardsEl = document.querySelector("#import-cards");
const importFileEl = document.querySelector("#import-file");
const backupReminderEl = document.querySelector("#backup-reminder");
const backupNowEl = document.querySelector("#backup-now");
const backupLaterEl = document.querySelector("#backup-later");
const undoMoveEl = document.querySelector("#undo-move");
const libraryStatusEl = document.querySelector("#library-status");
const toggleSelectionEl = document.querySelector("#toggle-selection");
const toggleCardsEl = document.querySelector("#toggle-cards");
const bulkActionsEl = document.querySelector("#bulk-actions");
const bulkSelectAllEl = document.querySelector("#bulk-select-all");
const bulkSelectAllLabelEl = document.querySelector("#bulk-select-all-label");
const bulkSelectionCountEl = document.querySelector("#bulk-selection-count");
const clearSelectionEl = document.querySelector("#clear-selection");
const bulkTagNameEl = document.querySelector("#bulk-tag-name");
const bulkTagsEl = document.querySelector("#bulk-tags");
const bulkMoveEl = document.querySelector("#bulk-move");
const bulkMoreEl = document.querySelector("#bulk-more");
const bulkTagsPanelEl = document.querySelector("#bulk-tags-panel");
const bulkMovePanelEl = document.querySelector("#bulk-move-panel");
const bulkMorePanelEl = document.querySelector("#bulk-more-panel");
const bulkExportPanelEl = document.querySelector("#bulk-export-panel");
const bulkTagListEl = document.querySelector("#bulk-tag-list");
const bulkTagStatusEl = document.querySelector("#bulk-tag-status");
const bulkNewTagFormEl = document.querySelector("#bulk-new-tag-form");
const bulkApplyTagsEl = document.querySelector("#bulk-apply-tags");
const bulkCancelTagsEl = document.querySelector("#bulk-cancel-tags");
const bulkExportBackEl = document.querySelector("#bulk-export-back");
const bulkCopyEl = document.querySelector("#bulk-copy");
const bulkExportEl = document.querySelector("#bulk-export");
const bulkArchiveEl = document.querySelector("#bulk-archive");
const bulkRestoreEl = document.querySelector("#bulk-restore");
const bulkDeleteEl = document.querySelector("#bulk-delete");

let cards = [];
let localExplanations = false;
let backupReminder = {};
let pendingTagSelection = null;
let pendingCaptureId = null;
let captureResetTimer;
let selectionMode = false;
let menuButton = null;
let lastMove = null;
const cardUiState = new Map();
const selectedCardIds = new Set();
const expandedCardIds = new Set();
const bulkTagDraft = new Map();
let bulkPanel = null;
let bulkPanelOrigin = null;
let bulkSelectionKey = "";
let bulkBusy = false;

document.addEventListener("DOMContentLoaded", init);

async function init() {
  initTooltips();
  const [initialCards, reminder, preferences] = await Promise.all([
    getCards(),
    getBackupReminder(),
    FEATURES.onDevice ? chrome.storage.local.get(SETTINGS_KEY) : null
  ]);
  cards = initialCards;
  backupReminder = reminder;
  localExplanations = preferences?.[SETTINGS_KEY]?.localExplanations === true;
  render();

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") {
      return;
    }

    if (FEATURES.onDevice && changes[SETTINGS_KEY]) {
      localExplanations = changes[SETTINGS_KEY].newValue?.localExplanations === true;
    }

    if (changes[CARDS_KEY]) {
      cards = normalizeCardStatuses(changes[CARDS_KEY].newValue || []);
      if (!cards.length) {
        selectionMode = false;
        selectedCardIds.clear();
      }
      const currentIds = new Set(cards.map((card) => card.id));
      [...selectedCardIds].forEach((id) => {
        if (!currentIds.has(id)) {
          selectedCardIds.delete(id);
        }
      });
      [...expandedCardIds].forEach((id) => {
        if (!currentIds.has(id)) expandedCardIds.delete(id);
      });
      [...cardUiState.keys()].forEach((id) => {
        if (!currentIds.has(id)) cardUiState.delete(id);
      });
    }

    if (changes[BACKUP_REMINDER_KEY]) {
      backupReminder = normalizeBackupReminder(changes[BACKUP_REMINDER_KEY].newValue);
    }

    render();
  });
}

saveSelectionEl.addEventListener("click", async () => {
  clearTimeout(captureResetTimer);
  saveSelectionEl.disabled = true;
  captureLabelEl.textContent = "Saving…";

  try {
    const result = await chrome.runtime.sendMessage({
      type: "PHRASELET_SAVE_ACTIVE_SELECTION"
    });

    if (!result?.ok) {
      captureLabelEl.textContent = captureLabel;
      showLibraryStatus(result?.error || "Could not save the selection.", true);
      return;
    }

    captureLabelEl.textContent = result.duplicate ? "Already saved" : "Saved";
    if (result.truncated) {
      showLibraryStatus(`${captureLabelEl.textContent} a shortened selection (${MAX_PHRASE_LENGTH}-character limit).`);
    }
    if (!result.duplicate) {
      pendingCaptureId = result.cardId;
      highlightCapturedCard();
    }
  } catch {
    captureLabelEl.textContent = captureLabel;
    showLibraryStatus("Could not reach Phraselet. Reload the extension and try again.", true);
  } finally {
    saveSelectionEl.disabled = false;
    captureResetTimer = setTimeout(() => {
      captureLabelEl.textContent = captureLabel;
    }, 1200);
  }
});

optionsEl.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

libraryActionsEl.addEventListener("click", () => toggleMenu(libraryActionsEl));
exportCardsEl.addEventListener("click", () => showExportChoices(true));
document.querySelector("#export-back").addEventListener("click", () => showExportChoices(false));
exportMenuEl.addEventListener("click", exportFromMenu);
importCardsEl.addEventListener("click", () => importFileEl.click());
document.addEventListener("click", (event) => {
  if (!menuButton || menuButton === event.target) return;
  if (event.target.closest("#export-cards, #export-back")) return;
  closeMenu();
});
document.addEventListener("focusin", (event) => {
  if (menuButton && !menuButton.parentElement.contains(event.target)) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !menuButton) return;
  event.preventDefault();
  if (!exportMenuEl.hidden) showExportChoices(false);
  else closeMenu(true);
});

importFileEl.addEventListener("change", importCards);
toggleSelectionEl.addEventListener("click", toggleSelectionMode);
toggleCardsEl.addEventListener("click", () => {
  const expand = toggleCardsEl.getAttribute("aria-expanded") !== "true";
  cardsEl.querySelectorAll("[data-card-id]").forEach((card) => setExpanded(card, expand));
  updateExpandAll();
  closeMenu(true);
});
bulkSelectAllEl.addEventListener("change", toggleAllMatchingCards);
clearSelectionEl.addEventListener("click", clearBulkSelection);
bulkTagsEl.addEventListener("click", () => toggleBulkPanel(bulkTagsPanelEl, bulkTagsEl));
bulkMoreEl.addEventListener("click", () => toggleBulkPanel(bulkMorePanelEl, bulkMoreEl));
bulkMoveEl.addEventListener("click", () => {
  const selected = getSelectedCards();
  const hasCurrent = selected.some((card) => cardStatus(card) === "current");
  const hasArchived = selected.some((card) => cardStatus(card) === "archived");
  if (hasCurrent && hasArchived) toggleBulkPanel(bulkMovePanelEl, bulkMoveEl);
  else if (selected.length) applyBulkAction(hasArchived ? "restore" : "archive");
});
bulkCopyEl.addEventListener("click", () => {
  closeBulkPanels(true);
  copySelectedPhrases();
});
bulkExportEl.addEventListener("click", () => openBulkPanel(bulkExportPanelEl, bulkMoreEl));
bulkExportBackEl.addEventListener("click", () => openBulkPanel(bulkMorePanelEl, bulkMoreEl));
bulkExportPanelEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-bulk-export-format]");
  if (button) {
    closeBulkPanels(true);
    exportSelectedPhrases(button.dataset.bulkExportFormat);
  }
});
bulkNewTagFormEl.addEventListener("submit", addBulkTagDraft);
bulkApplyTagsEl.addEventListener("click", applyBulkTags);
bulkCancelTagsEl.addEventListener("click", () => closeBulkPanels(true));
bulkTagListEl.addEventListener("change", (event) => {
  const checkbox = event.target.closest("input[data-bulk-tag]");
  if (!checkbox || bulkBusy) return;
  const row = getBulkTagRows().find((item) => item.key === checkbox.dataset.bulkTag);
  if (!row) return;
  if ((row.count === getSelectedCards().length && checkbox.checked) || (!row.count && !checkbox.checked)) {
    bulkTagDraft.delete(row.key);
  } else {
    bulkTagDraft.set(row.key, { tag: row.tag, checked: checkbox.checked });
  }
  renderBulkTagList();
});
document.addEventListener("pointerdown", (event) => {
  if (bulkPanel && !bulkActionsEl.contains(event.target)) closeBulkPanels();
});
bulkActionsEl.addEventListener("focusout", (event) => {
  if (bulkPanel && event.relatedTarget && !bulkActionsEl.contains(event.relatedTarget)) closeBulkPanels();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && bulkPanel) {
    event.preventDefault();
    closeBulkPanels(true);
  }
});
document.defaultView?.addEventListener("resize", () => closeBulkPanels());
bulkArchiveEl.addEventListener("click", () => applyBulkAction("archive"));
bulkRestoreEl.addEventListener("click", () => applyBulkAction("restore"));
bulkDeleteEl.addEventListener("click", deleteSelectedCards);
backupNowEl.addEventListener("click", exportBackupNow);
backupLaterEl.addEventListener("click", snoozeBackupReminder);

searchEl.addEventListener("input", render);
viewFilterEl.addEventListener("change", render);
tagFilterEl.addEventListener("change", () => {
  closeTagManager();
  render();
});
manageTagEl.addEventListener("click", toggleTagManager);
tagManagerFormEl.addEventListener("submit", renameSelectedTag);
deleteTagEl.addEventListener("click", deleteSelectedTag);

undoMoveEl.addEventListener("click", async () => {
  if (!lastMove) return;
  const { id, operation } = lastMove;
  lastMove = null;
  undoMoveEl.hidden = true;
  try {
    await updateSelectedCard(id, operation);
    showLibraryStatus("Move undone.");
    findCardElement(id)?.querySelector(".card-title").focus();
  } catch (error) {
    showLibraryStatus(error.message, true);
  }
});

cardsEl.addEventListener("keydown", (event) => {
  const tab = event.target.closest('[role="tab"]');
  if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
  const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : tabs.find(item => item !== tab);
  next?.focus();
  next?.click();
});

cardsEl.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const { action, id } = button.dataset;

  if (action === "toggle-card") {
    const card = button.closest("[data-card-id]");
    if (selectionMode) {
      card.querySelector("input[data-action=select-card]").click();
    } else {
      toggleCard(card);
    }
    return;
  }

  if (action === "card-menu") {
    toggleMenu(button);
    return;
  }

  if (action === "cancel-panel") {
    const card = button.closest("[data-card-id]");
    button.form.reset();
    returnToReading(card);
    return;
  }

  if (action === "toggle-panel") {
    const card = button.closest("[data-card-id]");
    const panel = button.dataset.panel;
    closeMenu(true);
    showPanel(card, panel);
    if (panel === "edit" || panel === "add-tag" || panel === "related") {
      card.querySelector(`[data-panel-id="${panel}"] ${panel === "related" ? "button" : "input"}`)?.focus();
    }
    return;
  }

  if (action === "focus-card") {
    focusCard(id);
    return;
  }

  try {
    if (action === "remove-tag") {
      await updateSelectedCard(id, "remove_tag", button.dataset.tag);
    }

    if (action === "delete") {
      closeMenu(true);
      if (window.confirm("Delete this card? This cannot be undone.")) await updateSelectedCard(id, "delete");
    }

    if (action === "toggle-archive") {
      const card = cards.find((candidate) => candidate.id === id);
      if (card) {
        const archived = cardStatus(card) === "archived";
        const result = await updateSelectedCard(id, archived ? "restore" : "archive");
        if (result.changed) {
          lastMove = { id, operation: archived ? "archive" : "restore" };
          showLibraryStatus(archived ? "Entry restored" : "Entry archived", false, true);
          undoMoveEl.focus();
        }
      }
    }

    if (FEATURES.aiEnrichment && action === "enrich") {
      button.disabled = true;
      button.textContent = "Explaining…";
      try {
        const result = await chrome.runtime.sendMessage({
          type: "PHRASELET_ENRICH_CARD",
          cardId: id
        });
        if (!result?.ok) showLibraryStatus(result?.error || "Could not explain this phrase.", true);
      } finally {
        button.disabled = false;
        button.textContent = "Explain in context";
      }
    }

    if (FEATURES.aiEnrichment && action === "clear-explanation") {
      await mutateLibrary({ type: "PHRASELET_CLEAR_EXPLANATION", cardId: id });
    }
  } catch (error) {
    showLibraryStatus(error instanceof Error ? error.message : "Could not update the card", true);
  }
});

cardsEl.addEventListener("change", (event) => {
  const checkbox = event.target.closest('input[data-action="select-card"]');
  if (!checkbox) {
    return;
  }

  if (checkbox.checked) {
    selectedCardIds.add(checkbox.dataset.id);
  } else {
    selectedCardIds.delete(checkbox.dataset.id);
  }
  render();
});

cardsEl.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-action]");
  if (!form) {
    return;
  }

  event.preventDefault();

  try {
    if (form.dataset.action === "edit-card") {
      const saved = await saveCardEdits(form);
      if (saved) {
        const card = findCardElement(form.dataset.id);
        if (card) {
          card.querySelector("form[data-action=edit-card]").reset();
          returnToReading(card);
        }
      }
      return;
    }

    if (form.dataset.action !== "add-tag") {
      return;
    }

    const card = cards.find((candidate) => candidate.id === form.dataset.id);
    const input = form.elements.namedItem("tag");
    const tag = normalizeTag(input?.value);

    if (!card || !tag) {
      return;
    }

    const tags = normalizeTags(card.tags);
    if (tags.some((candidate) => normalizeTagKey(candidate) === normalizeTagKey(tag))) {
      showLibraryStatus(`Already tagged ${tag}.`, true);
      return;
    }

    if (tags.length >= 12) {
      showLibraryStatus("A card can have up to 12 tags.", true);
      return;
    }

    await updateSelectedCard(card.id, "add_tag", tag);
    const currentForm = [...cardsEl.querySelectorAll('form[data-action="add-tag"]')]
      .find((candidate) => candidate.dataset.id === card.id);
    const currentInput = currentForm?.elements.namedItem("tag");
    if (currentInput) {
      currentInput.value = "";
      if (!currentForm.hidden) currentInput.focus();
    }
  } catch (error) {
    showLibraryStatus(error instanceof Error ? error.message : "Could not save changes", true);
  }
});

async function saveCardEdits(form) {
  const card = cards.find((candidate) => candidate.id === form.dataset.id);
  if (!card) {
    return;
  }

  const selectedText = cleanText(form.elements.namedItem("selectedText")?.value);
  const contextText = cleanText(form.elements.namedItem("contextText")?.value);
  const sourceTitle = cleanText(form.elements.namedItem("sourceTitle")?.value);
  const note = cleanMultilineText(form.elements.namedItem("note")?.value, 2000);

  if (!selectedText) {
    showLibraryStatus("Saved text cannot be empty.", true);
    return;
  }

  const duplicate = cards.find((candidate) => (
    candidate.id !== card.id
    && cardIdentity(candidate) === cardIdentity({ selectedText, sourceUrl: card.sourceUrl })
  ));
  if (duplicate) {
    showLibraryStatus("That text is already saved from this page.", true);
    return;
  }

  const editedFields = {
    selectedText,
    contextText,
    sourceTitle,
    note
  };

  const changes = Object.fromEntries(Object.entries(editedFields)
    .filter(([field, value]) => value !== (card[field] || "")));
  await mutateLibrary({ type: "PHRASELET_UPDATE_CARD", cardId: card.id, changes });
  showLibraryStatus("Saved changes.");
  return true;
}

function toggleSelectionMode() {
  selectionMode = !selectionMode;
  if (!selectionMode) {
    selectedCardIds.clear();
  }
  closeBulkPanels();
  closeTagManager();
  render();
}

function toggleAllMatchingCards() {
  const visibleIds = getVisibleCards().map((card) => card.id);

  if (bulkSelectAllEl.checked) {
    visibleIds.forEach((id) => selectedCardIds.add(id));
  } else {
    visibleIds.forEach((id) => selectedCardIds.delete(id));
  }
  render();
}

function clearBulkSelection() {
  selectedCardIds.clear();
  render();
}

async function applyBulkAction(operation) {
  if (bulkBusy || !selectedCardIds.size) return;
  const cardIds = [...selectedCardIds];
  closeBulkPanels();
  setBulkControlsDisabled(true);
  try {
    const result = await mutateLibrary({
      type: "PHRASELET_BULK_UPDATE_CARDS", operation, cardIds
    });
    cards = await getCards();
    showLibraryStatus(`${operation === "archive" ? "Archived" : "Restored"} ${cardCount(result.changed)}.`);
  } catch (error) {
    showLibraryStatus(error.message || "Could not update the selected cards.", true);
  } finally {
    setBulkControlsDisabled(false);
    render();
    bulkMoveEl.focus();
  }
}

function toggleBulkPanel(panel, origin) {
  if (bulkPanel === panel) closeBulkPanels(true);
  else openBulkPanel(panel, origin);
}

function openBulkPanel(panel, origin) {
  if (bulkBusy || !selectedCardIds.size) return;
  closeBulkPanels();
  closeMenu();
  bulkPanel = panel;
  bulkPanelOrigin = origin;
  panel.hidden = false;
  origin.setAttribute("aria-controls", panel.id);
  origin.setAttribute("aria-expanded", "true");
  if (panel === bulkTagsPanelEl) renderBulkTagList();
  positionBulkPanel();
  (panel.querySelector("input, button") || origin).focus();
}

function closeBulkPanels(restoreFocus = false) {
  const origin = bulkPanelOrigin;
  [bulkTagsPanelEl, bulkMovePanelEl, bulkMorePanelEl, bulkExportPanelEl].forEach((panel) => {
    panel.hidden = true;
  });
  [bulkTagsEl, bulkMoreEl].forEach((button) => button.setAttribute("aria-expanded", "false"));
  if (bulkMoveEl.hasAttribute("aria-controls")) bulkMoveEl.setAttribute("aria-expanded", "false");
  bulkMoreEl.setAttribute("aria-controls", "bulk-more-panel");
  bulkPanel = null;
  bulkPanelOrigin = null;
  bulkTagDraft.clear();
  bulkTagNameEl.value = "";
  bulkTagStatusEl.textContent = "";
  if (restoreFocus) origin?.focus();
}

function positionBulkPanel() {
  if (!bulkPanel) return;
  const rect = bulkActionsEl.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - 12;
  const above = rect.top - 12;
  const opensAbove = below < 260 && above > below;
  bulkPanel.classList.toggle("opens-above", opensAbove);
  bulkPanel.style.maxHeight = `${Math.max(100, opensAbove ? above : below)}px`;
}

function getBulkTagRows() {
  const rows = new Map();
  getSelectedCards().forEach((card) => normalizeTags(card.tags).forEach((tag) => {
    const key = normalizeTagKey(tag);
    const row = rows.get(key) || { key, tag, count: 0 };
    row.count += 1;
    rows.set(key, row);
  }));
  bulkTagDraft.forEach(({ tag }, key) => {
    if (!rows.has(key)) rows.set(key, { key, tag, count: 0 });
  });
  return [...rows.values()].sort((left, right) => left.tag.localeCompare(right.tag));
}

function renderBulkTagList() {
  const focusedKey = document.activeElement?.dataset?.bulkTag;
  const selectedCount = getSelectedCards().length;
  const rows = getBulkTagRows();
  const rowsByKey = new Map(rows.map((row) => [row.key, row]));
  bulkTagListEl.innerHTML = rows.length ? rows.map(({ key, tag, count }) => {
    const draft = bulkTagDraft.get(key);
    const mixed = !draft && count > 0 && count < selectedCount;
    const checked = draft ? draft.checked : count === selectedCount;
    return `<label class="bulk-tag-option">
      <input type="checkbox" data-bulk-tag="${escapeAttribute(key)}" ${checked ? "checked" : ""} ${bulkBusy ? "disabled" : ""}>
      <span>${escapeHtml(tag)}</span>${mixed ? "<small>Some cards</small>" : ""}
    </label>`;
  }).join("") : '<p class="bulk-tag-empty">No tags on these cards yet.</p>';
  bulkTagListEl.querySelectorAll("input[data-bulk-tag]").forEach((checkbox) => {
    const row = rowsByKey.get(checkbox.dataset.bulkTag);
    checkbox.indeterminate = !bulkTagDraft.has(row.key) && row.count > 0 && row.count < selectedCount;
    if (row.key === focusedKey) checkbox.focus();
  });
  bulkApplyTagsEl.disabled = bulkBusy || !bulkTagDraft.size;
  positionBulkPanel();
}

function addBulkTagDraft(event) {
  event.preventDefault();
  if (bulkBusy) return;
  const tag = normalizeTag(bulkTagNameEl.value);
  if (!tag) return;
  const key = normalizeTagKey(tag);
  const canonical = cards.flatMap((card) => normalizeTags(card.tags)).find((candidate) => normalizeTagKey(candidate) === key) || tag;
  bulkTagDraft.set(key, { tag: canonical, checked: true });
  bulkTagNameEl.value = "";
  bulkTagStatusEl.textContent = "";
  renderBulkTagList();
  bulkTagNameEl.focus();
}

async function applyBulkTags() {
  if (bulkBusy || !selectedCardIds.size || !bulkTagDraft.size) return;
  const additions = [...bulkTagDraft.values()].filter((item) => item.checked).map((item) => item.tag);
  const removals = [...bulkTagDraft.values()].filter((item) => !item.checked).map((item) => item.tag);
  const cardIds = [...selectedCardIds];
  setBulkControlsDisabled(true);
  bulkTagStatusEl.textContent = "";
  try {
    const result = await mutateLibrary({
      type: "PHRASELET_BULK_UPDATE_CARDS", operation: "update_tags", cardIds,
      addTags: additions, removeTags: removals
    });
    cards = await getCards();
    closeBulkPanels();
    showLibraryStatus(`Updated tags on ${cardCount(result.changed)}.`);
  } catch (error) {
    bulkTagStatusEl.textContent = error.message || "Could not update tags. Try again.";
    if (bulkPanel !== bulkTagsPanelEl) showLibraryStatus(bulkTagStatusEl.textContent, true);
  } finally {
    setBulkControlsDisabled(false);
    render();
    if (bulkPanel === bulkTagsPanelEl) bulkApplyTagsEl.focus();
    else bulkTagsEl.focus();
  }
}

async function deleteSelectedCards() {
  const count = selectedCardIds.size;
  if (bulkBusy) return;
  closeBulkPanels(true);
  if (!count || !window.confirm(`Delete ${cardCount(count)}? This cannot be undone.`)) {
    return;
  }

  setBulkControlsDisabled(true);
  try {
    const result = await chrome.runtime.sendMessage({
      type: "PHRASELET_BULK_UPDATE_CARDS",
      operation: "delete",
      cardIds: [...selectedCardIds]
    });

    if (!result?.ok) {
      showLibraryStatus(result?.error || "Could not delete the selected cards.", true);
      return;
    }

    selectedCardIds.clear();
    showLibraryStatus(`Deleted ${cardCount(result.changed)}.`);
  } catch {
    showLibraryStatus("Could not delete the selected cards.", true);
  } finally {
    setBulkControlsDisabled(false);
    render();
  }
}

function setBulkControlsDisabled(disabled) {
  bulkBusy = disabled;
  bulkActionsEl.querySelectorAll("button, input").forEach((control) => { control.disabled = disabled; });
  cardsEl.querySelectorAll('[data-action="select-card"]').forEach((control) => { control.disabled = disabled; });
  toggleSelectionEl.disabled = disabled;
}

function findCardElement(id) {
  return [...cardsEl.querySelectorAll("[data-card-id]")]
    .find((candidate) => candidate.dataset.cardId === id);
}

function focusCard(id) {
  searchEl.value = "";
  tagFilterEl.value = "";
  const focusedCard = cards.find((card) => card.id === id);
  viewFilterEl.value = focusedCard ? cardStatus(focusedCard) : "current";
  closeTagManager();
  render();

  const cardEl = findCardElement(id);
  if (!cardEl) {
    return;
  }

  if (!expandedCardIds.has(id)) toggleCard(cardEl);
  cardEl.querySelector(".card-title").focus();
  highlightCard(cardEl);
}

// The worker reply and the storage change can arrive in either order.
function highlightCapturedCard() {
  if (!pendingCaptureId || !cards.some(card => card.id === pendingCaptureId)) return;
  const cardEl = findCardElement(pendingCaptureId);
  pendingCaptureId = null;
  if (cardEl) highlightCard(cardEl);
}

function highlightCard(cardEl) {
  cardEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
  cardEl.classList.add("is-focused");
  setTimeout(() => cardEl.classList.remove("is-focused"), 1600);
}

function rememberCardUiState() {
  const currentIds = new Set(cards.map((card) => card.id));
  cardsEl.querySelectorAll("[data-card-id]").forEach((cardEl) => {
    if (!currentIds.has(cardEl.dataset.cardId)) return;
    const edits = {};
    cardEl.querySelectorAll('form[data-action="edit-card"] input, form[data-action="edit-card"] textarea').forEach((field) => {
      if (field.value !== field.defaultValue) edits[field.name] = field.value;
    });
    const tagValue = cardEl.querySelector('form[data-action="add-tag"] input')?.value || "";
    const panel = cardEl.querySelector("[data-panel-id]:not([hidden])")?.dataset.panelId;
    const { cardId: id, reading } = cardEl.dataset;
    if (Object.keys(edits).length || tagValue || panel !== "context") cardUiState.set(id, { edits, tagValue, panel, reading });
    else cardUiState.delete(id);
  });
}

function restoreCardUiState() {
  cardsEl.querySelectorAll("[data-card-id]").forEach((cardEl) => {
    const state = cardUiState.get(cardEl.dataset.cardId);
    setExpanded(cardEl, expandedCardIds.has(cardEl.dataset.cardId));
    cardEl.dataset.reading = state?.reading || "context";
    showPanel(cardEl, state?.panel || "context");
    if (!state) return;
    const form = cardEl.querySelector('form[data-action="edit-card"]');
    Object.entries(state.edits).forEach(([name, value]) => {
      const field = form?.elements.namedItem(name);
      if (field) field.value = value;
    });
    const tagInput = cardEl.querySelector('form[data-action="add-tag"] input');
    if (tagInput) tagInput.value = state.tagValue;
  });
}

function setExpanded(card, expanded) {
  const id = card.dataset.cardId;
  if (expanded) expandedCardIds.add(id);
  else expandedCardIds.delete(id);
  const open = expanded && !selectionMode;
  card.classList.toggle("is-expanded", open);
  card.querySelector(".card-details").hidden = !open;
  if (!selectionMode) card.querySelector(".card-title").setAttribute("aria-expanded", String(open));
}

function toggleCard(card) {
  const opening = !expandedCardIds.has(card.dataset.cardId);
  if (opening) {
    cardsEl.querySelectorAll(".is-expanded").forEach((other) => setExpanded(other, false));
  }
  setExpanded(card, opening);
  updateExpandAll();
  if (opening) card.querySelector(".reading-bar").scrollIntoView({ block: "nearest" });
}

function updateExpandAll() {
  const visible = cardsEl.querySelectorAll("[data-card-id]");
  const allOpen = visible.length > 0 && [...visible].every(card => expandedCardIds.has(card.dataset.cardId));
  toggleCardsEl.textContent = allOpen ? "Collapse all" : "Expand all";
  toggleCardsEl.setAttribute("aria-expanded", String(allOpen));
  toggleCardsEl.disabled = selectionMode || !visible.length;
}

function render() {
  rememberCardUiState();
  const focusedTagForm = document.activeElement?.closest?.('form[data-action="add-tag"]');
  const focusedTagId = focusedTagForm?.dataset.id;
  const focusedTagValue = focusedTagForm?.elements.namedItem("tag")?.value;
  renderTagFilter();
  const query = searchEl.value.trim();
  const selectedTag = normalizeTagKey(tagFilterEl.value);
  const selectedStatus = viewFilterEl.value;
  const visibleCards = getVisibleCards(query, selectedTag, selectedStatus);

  countEl.textContent = query || selectedTag || selectedStatus !== "current"
    ? `${visibleCards.length} of ${cards.length} cards`
    : cardCount(visibleCards.length);
  exportCardsEl.disabled = cards.length === 0;
  toggleSelectionEl.disabled = bulkBusy || (cards.length === 0 && !selectionMode);
  closeMenu();
  renderBackupReminder();
  renderBulkActions(visibleCards);

  cardsEl.innerHTML = visibleCards.length
    ? visibleCards.map(renderCard).join("")
    : emptyState(query, selectedTag, selectedStatus);
  restoreCardUiState();
  updateExpandAll();
  highlightCapturedCard();
  if (focusedTagId) {
    const form = [...cardsEl.querySelectorAll('form[data-action="add-tag"]')]
      .find((candidate) => candidate.dataset.id === focusedTagId && !candidate.hidden);
    const input = form?.elements.namedItem("tag");
    if (input) {
      input.value = focusedTagValue || "";
      input.focus();
    }
  }
  if (bulkBusy) setBulkControlsDisabled(true);
}

function getVisibleCards(
  query = searchEl.value.trim(),
  selectedTag = normalizeTagKey(tagFilterEl.value),
  selectedStatus = viewFilterEl.value
) {
  return rankCards(cards, {
    query,
    tag: selectedTag,
    status: selectedStatus,
    includeEnrichment: FEATURES.aiEnrichment
  });
}

function renderBulkActions(visibleCards) {
  cardsEl.classList.toggle("is-selecting", selectionMode);
  bulkActionsEl.hidden = !selectionMode;
  toggleSelectionEl.textContent = selectionMode ? "Done" : "Select";
  toggleSelectionEl.setAttribute("aria-pressed", String(selectionMode));

  const selectionKey = JSON.stringify([...selectedCardIds].sort());
  if (!selectionMode || bulkSelectionKey !== selectionKey) closeBulkPanels();
  bulkSelectionKey = selectionKey;
  if (!selectionMode) return;

  const visibleIds = visibleCards.map((card) => card.id);
  const visibleSelected = visibleIds.filter((id) => selectedCardIds.has(id)).length;
  const selectedCards = cards.filter((card) => selectedCardIds.has(card.id));
  const hasSelection = selectedCardIds.size > 0;
  const hasCurrentSelection = selectedCards.some((card) => cardStatus(card) === "current");
  const hasArchivedSelection = selectedCards.some((card) => cardStatus(card) === "archived");
  const allVisibleSelected = visibleIds.length > 0 && visibleSelected === visibleIds.length;

  bulkSelectAllEl.checked = allVisibleSelected;
  bulkSelectAllEl.indeterminate = visibleSelected > 0 && !allVisibleSelected;
  bulkSelectAllEl.disabled = visibleIds.length === 0;
  bulkSelectAllLabelEl.textContent = visibleIds.length
    ? "All matching"
    : "No matching cards";
  bulkSelectionCountEl.textContent = `${selectedCardIds.size} selected`;
  clearSelectionEl.disabled = !hasSelection;
  bulkTagsEl.disabled = !hasSelection;
  bulkMoveEl.disabled = !hasSelection;
  bulkMoreEl.disabled = !hasSelection;
  bulkMoveEl.textContent = hasCurrentSelection && hasArchivedSelection ? "Move…" : hasArchivedSelection ? "Restore" : "Archive";
  if (hasCurrentSelection && hasArchivedSelection) {
    bulkMoveEl.setAttribute("aria-controls", "bulk-move-panel");
    bulkMoveEl.setAttribute("aria-expanded", String(bulkPanel === bulkMovePanelEl));
  } else {
    bulkMoveEl.removeAttribute("aria-controls");
    bulkMoveEl.removeAttribute("aria-expanded");
  }
  bulkArchiveEl.disabled = !hasCurrentSelection;
  bulkRestoreEl.disabled = !hasArchivedSelection;
  if (!hasSelection) closeBulkPanels();
  if (bulkPanel === bulkTagsPanelEl) renderBulkTagList();
  if (bulkBusy) setBulkControlsDisabled(true);
}

function renderCard(card) {
  const ai = card.ai || {};
  const cardId = escapeAttribute(card.id);
  const understandPanelId = disclosureId(card.id, "understand");
  const relatedPanelId = disclosureId(card.id, "related");
  const contextPanelId = disclosureId(card.id, "context");
  const editPanelId = disclosureId(card.id, "edit");
  const isArchived = cardStatus(card) === "archived";
  const showExplanation = FEATURES.aiEnrichment && (!FEATURES.onDevice || localExplanations
    || hasSavedExplanation(ai) || ai.status === "pending");
  const status = isArchived
    ? "Archived"
    : showExplanation && Object.hasOwn(STATUS_LABELS, ai.status) ? STATUS_LABELS[ai.status] : "";
  const sourceUrl = safeSourceUrl(card.sourceUrl);
  const sourceLabel = cleanText(card.sourceTitle) || hostnameFromUrl(sourceUrl);
  const source = sourceUrl
    ? `<a class="source-link" href="${escapeAttribute(sourceUrl)}" target="_blank" rel="noreferrer">
        <span>${escapeHtml(sourceLabel)}</span>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9l6-6M3 3h6v6"/></svg>
      </a>`
    : sourceLabel ? `<span class="source-label">${escapeHtml(sourceLabel)}</span>` : "";
  const tags = normalizeTags(card.tags);
  const labels = tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("");
  const extra = tags.length > 2
    ? `<button class="extra-tags" data-action="toggle-card" type="button" aria-label="Show ${tags.length - 2} more tags">+${tags.length - 2}</button>` : "";
  const tagFormId = disclosureId(card.id, "add-tag");
  const detailsId = disclosureId(card.id, "details");
  const menuId = disclosureId(card.id, "actions");
  const relatedPhrases = renderRelatedPhrases(card, relatedPanelId);
  const isSelected = selectedCardIds.has(card.id);
  const selector = selectionMode
    ? `<label class="card-selector">
        <input data-action="select-card" data-id="${cardId}" type="checkbox" ${isSelected ? "checked" : ""}>
        <span class="sr-only">Select ${escapeHtml(card.selectedText)}</span>
      </label>`
    : "";

  return `
    <article class="phrase-card ${isArchived ? "is-archived" : ""} ${isSelected ? "is-selected" : ""}" data-card-id="${cardId}">
      ${selector}
      <h2><button type="button" class="card-title" data-action="toggle-card"
        ${selectionMode ? `aria-pressed="${isSelected}"` : `aria-expanded="false" aria-controls="${detailsId}"`}>
        <span>${escapeHtml(card.selectedText)}</span>
      </button></h2>
      ${card.note ? `<p class="card-note"><span class="sr-only">Note: </span>${escapeHtml(card.note)}</p>` : ""}
      ${source || status || labels ? `<div class="card-meta">
        ${source}
        ${status ? `<span class="status-badge">${escapeHtml(status)}</span>` : ""}
        ${labels ? `<div class="tag-labels">${labels}${selectionMode ? "" : extra}</div>` : ""}
      </div>` : ""}
      <div class="card-details" id="${detailsId}" hidden>
        <div class="reading-bar">
          <div role="tablist" aria-label="Read saved phrase">
            ${renderReadingTab("context", "Context", contextPanelId)}
            ${showExplanation ? renderReadingTab("understand", "AI explanation", understandPanelId) : ""}
          </div>
          <div class="menu-shell">
            <button class="more-button" type="button" data-action="card-menu" aria-label="Card actions" aria-controls="${menuId}" aria-expanded="false">•••</button>
            <div id="${menuId}" class="action-menu" hidden>
              ${renderDisclosureControl("edit", "Edit", editPanelId)}
              ${renderDisclosureControl("add-tag", "Add tag", tagFormId)}
              ${relatedPhrases ? renderDisclosureControl("related", "Related", relatedPanelId) : ""}
              <hr>
              <button data-action="toggle-archive" data-id="${cardId}" type="button">${isArchived ? "Restore" : "Archive"}</button>
              <button class="delete-action" data-action="delete" data-id="${cardId}" type="button">Delete</button>
            </div>
          </div>
        </div>
        <div id="${contextPanelId}" role="tabpanel" aria-labelledby="${contextPanelId}-tab" tabindex="0" class="card-disclosure-panel source-context" data-panel-id="context" hidden><p>${renderContext(card)}</p></div>
        ${showExplanation ? renderUnderstanding(card, understandPanelId) : ""}
        ${renderCardEditor(card, cardId, editPanelId)}
        ${renderCardTagEditor(card, cardId, tagFormId)}
        ${relatedPhrases?.panel || ""}
      </div>
    </article>
  `;
}

function renderContext(card) {
  const text = cleanText(card.contextText);
  const phrase = cleanText(card.selectedText);
  if (!text || text === phrase) return "No surrounding text was saved.";
  const index = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (index < 0 || !phrase) return escapeHtml(text);
  const end = index + phrase.length;
  return escapeHtml(text.slice(0, index)) + `<mark>${escapeHtml(text.slice(index, end))}</mark>` + escapeHtml(text.slice(end));
}

function hasSavedExplanation(ai) {
  // Older builds stored setup instructions in the summary when no key was configured.
  if (ai?.status === "needs_api_key" && !ai.error) return false;
  return Boolean(ai?.summary || ai?.contextMeaning || ai?.examples?.length || ai?.relatedTerms?.length);
}

function renderUnderstanding(card, panelId) {
  const ai = card.ai || {};
  const cardId = escapeAttribute(card.id);
  const pending = ai.status === "pending";
  const hasExplanation = hasSavedExplanation(ai);
  const phrase = cleanText(card.selectedText).slice(0, 500);
  const savedContext = cleanText(card.contextText);
  const context = savedContext === phrase ? "" : savedContext.slice(0, 1200);
  const needsContext = FEATURES.onDevice && !context;
  const examples = Array.isArray(ai.examples) ? ai.examples : [];
  return `
    <section id="${panelId}" class="card-disclosure-panel understanding-panel" data-panel-id="understand" role="tabpanel" aria-labelledby="${panelId}-tab" tabindex="0" hidden>
      ${hasExplanation && ai.contextMeaning ? `<div><h3>${FEATURES.onDevice ? "Possible meaning in context" : "Meaning in context"}</h3><p>${escapeHtml(ai.contextMeaning)}</p></div>` : ""}
      ${hasExplanation && ai.summary ? `<div><h3>Plain meaning</h3><p>${escapeHtml(ai.summary)}</p></div>` : ""}
      ${examples.length ? `<div><h3>Generated example${examples.length === 1 ? "" : "s"}</h3><ul class="examples">${examples.map((example) => `<li>${escapeHtml(example)}</li>`).join("")}</ul></div>` : ""}
      ${Array.isArray(ai.relatedTerms) && ai.relatedTerms.length ? `<div><h3>Related terms</h3><p>${ai.relatedTerms.map(escapeHtml).join(", ")}</p></div>` : ""}
      ${hasExplanation ? `<p class="understanding-help">AI can make mistakes.${FEATURES.onDevice ? " Check the meaning against the original passage." : ""}</p>` : ""}
      ${ai.error ? `<p class="error-text" role="alert">${escapeHtml(ai.error)}</p>` : ""}
      ${pending ? `
        <p class="understanding-help" role="status">Explaining this phrase…</p>
        <div class="understanding-actions"><button data-action="clear-explanation" data-id="${cardId}" type="button">Cancel explanation</button></div>
      ` : ""}
      ${!pending && !hasExplanation && needsContext ? '<p class="understanding-help">Add surrounding text in Edit to explain this phrase in context.</p>' : ""}
      ${!pending && !hasExplanation && !needsContext ? `
        ${!context ? '<p class="understanding-help">No surrounding context was saved. An explanation can cover general meaning only.</p>' : ""}
        <details class="understanding-input"><summary>${FEATURES.onDevice ? "Text used on this device" : "Text shared with the provider"}</summary>
          <h3>Saved phrase</h3><p>${escapeHtml(phrase)}</p>
          <h3>Saved context${savedContext.length > 1200 ? " (first 1,200 characters)" : ""}</h3><p>${context ? escapeHtml(context) : "No additional context."}</p>
        </details>
        <p class="understanding-help">${FEATURES.onDevice
          ? "Chrome uses Gemini Nano on this device. The explanation is saved with this card."
          : "This sends the phrase and up to 1,200 characters of saved context to your AI provider. The explanation is saved on this device."}</p>
        <div class="understanding-actions"><button data-action="enrich" data-id="${cardId}" type="button">Explain in context</button></div>
      ` : ""}
    </section>
  `;
}

function renderTags(card, cardId) {
  const tags = normalizeTags(card.tags);
  const tagButtons = tags.map((tag) => `
    <button
      class="tag-chip"
      data-action="remove-tag"
      data-id="${cardId}"
      data-tag="${escapeAttribute(tag)}"
      type="button"
      aria-label="Remove tag ${escapeAttribute(tag)}"
    >${escapeHtml(tag)} <span aria-hidden="true">×</span></button>
  `).join("");

  return tagButtons ? `<div class="tag-controls" role="group" aria-label="Tags">${tagButtons}</div>` : "";
}

function renderCardTagEditor(card, cardId, formId) {
  return `
    <form id="${formId}" class="card-tag-editor card-disclosure-panel" data-action="add-tag" data-id="${cardId}" data-panel-id="add-tag" hidden>
      ${renderTags(card, cardId)}
      <input name="tag" type="text" maxlength="40" placeholder="Tag name" aria-label="Add a tag to ${escapeAttribute(card.selectedText)}" list="tag-suggestions" autocomplete="off">
      <button type="button" class="text-button" data-action="cancel-panel">Cancel</button>
      <button type="submit" class="secondary-button">Add tag</button>
    </form>
  `;
}

function renderRelatedPhrases(card, panelId) {
  const relatedCards = findRelatedCards(card);
  if (!relatedCards.length) {
    return null;
  }

  const links = relatedCards.map(({ card: relatedCard, sharedTags }) => `
    <button data-action="focus-card" data-id="${escapeAttribute(relatedCard.id)}" type="button">
      ${escapeHtml(relatedCard.selectedText)}
      <span>${sharedTags} shared ${sharedTags === 1 ? "tag" : "tags"}</span>
    </button>
  `).join("");

  return {
    panel: `<div id="${panelId}" class="card-disclosure-panel related-list" data-panel-id="related" hidden>${links}</div>`
  };
}

function findRelatedCards(card) {
  const tagKeys = new Set(normalizeTags(card.tags).map(normalizeTagKey));
  if (!tagKeys.size) {
    return [];
  }

  return cards
    .filter((candidate) => candidate.id !== card.id)
    .map((candidate) => ({
      card: candidate,
      sharedTags: normalizeTags(candidate.tags)
        .filter((tag) => tagKeys.has(normalizeTagKey(tag))).length
    }))
    .filter((candidate) => candidate.sharedTags > 0)
    .sort((left, right) => right.sharedTags - left.sharedTags)
    .slice(0, 5);
}

function renderCardEditor(card, cardId, panelId) {
  return `
    <div id="${panelId}" class="card-editor card-disclosure-panel" data-panel-id="edit" hidden>
      <form data-action="edit-card" data-id="${cardId}">
        <label>
          <span>Saved text</span>
          <input name="selectedText" type="text" maxlength="500" value="${escapeAttribute(card.selectedText)}" required>
        </label>
        <label>
          <span>Note</span>
          <textarea name="note" maxlength="2000" rows="3">${escapeHtml(card.note)}</textarea>
        </label>
        <label>
          <span>Source title</span>
          <input name="sourceTitle" type="text" maxlength="300" value="${escapeAttribute(card.sourceTitle)}">
        </label>
        <label>
          <span>Source context</span>
          <textarea name="contextText" maxlength="3000" rows="4">${escapeHtml(card.contextText)}</textarea>
        </label>
        <div class="edit-actions">
          <button type="button" class="text-button" data-action="cancel-panel">Cancel</button>
          <button class="primary-button" type="submit">Save changes</button>
        </div>
      </form>
      ${FEATURES.aiEnrichment && hasSavedExplanation(card.ai) && card.ai.status !== "pending"
        ? `<button class="text-button" data-action="clear-explanation" data-id="${cardId}" type="button">Remove AI explanation</button>` : ""}
    </div>
  `;
}

function renderReadingTab(panel, label, panelId) {
  return `<button role="tab" id="${panelId}-tab" aria-controls="${panelId}" data-panel="${panel}" data-action="toggle-panel" type="button">${label}</button>`;
}

function renderDisclosureControl(panel, label, panelId) {
  return `<button data-action="toggle-panel" data-panel="${panel}" type="button" aria-expanded="false" aria-controls="${panelId}">${label}</button>`;
}

function disclosureId(cardId, panel) {
  const token = String(cardId).replace(/[^a-zA-Z0-9_-]/g, "-");
  return `card-${token}-${panel}`;
}

function returnToReading(card) {
  showPanel(card, card.dataset.reading);
  card.querySelector('[role="tab"][aria-selected="true"]').focus();
}

function showPanel(card, name) {
  const panels = [...card.querySelectorAll("[data-panel-id]")];
  const selected = panels.find(panel => panel.dataset.panelId === name) || panels[0];
  const reading = selected.matches('[role="tabpanel"]');
  if (reading) card.dataset.reading = selected.dataset.panelId;
  for (const panel of panels) panel.hidden = panel !== selected;
  card.querySelectorAll("[data-panel]").forEach(button => {
    const active = button.dataset.panel === selected.dataset.panelId;
    if (button.matches('[role="tab"]')) {
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active || (!reading && button.dataset.panel === "context") ? 0 : -1;
    } else {
      button.setAttribute("aria-expanded", String(active));
    }
  });
}

function emptyState(query, selectedTag, selectedStatus) {
  const filtered = query || selectedTag || selectedStatus !== "current";
  const hasCards = cards.length > 0;
  const heading = !hasCards
    ? "Save what made you pause"
    : filtered ? "No matches" : "No current cards";
  const copy = !hasCards
    ? "Highlight text on a webpage, open Phraselet and click <strong>Capture selection</strong>."
    : filtered ? "Try a broader search or clear a filter." : "Restore an archived card or save something new.";
  return `
    <section class="empty-state">
      <h2>${heading}</h2>
      <p>${copy}</p>
    </section>
  `;
}

function renderTagFilter() {
  const requestedValue = pendingTagSelection === null
    ? tagFilterEl.value
    : pendingTagSelection;
  const previousValue = normalizeTagKey(requestedValue);
  pendingTagSelection = null;
  const tags = normalizeTags(cards.flatMap((card) => card.tags || []), Infinity)
    .sort((left, right) => left.localeCompare(right));

  tagFilterEl.innerHTML = [
    '<option value="">All tags</option>',
    ...tags.map((tag) => `<option value="${escapeAttribute(tag)}">${escapeHtml(tag)}</option>`)
  ].join("");
  tagSuggestionsEl.innerHTML = tags
    .map((tag) => `<option value="${escapeAttribute(tag)}"></option>`)
    .join("");

  const selectedTag = tags.find((tag) => normalizeTagKey(tag) === previousValue);
  tagFilterEl.value = selectedTag || "";
  tagFilterEl.dataset.tooltip = selectedTag || "Filter by tag";
  tagFilterEl.disabled = tags.length === 0;
  manageTagEl.disabled = !selectedTag;
  manageTagEl.hidden = !selectedTag;

  if (!tagManagerEl.hidden) {
    if (selectedTag) {
      tagNameEl.value = selectedTag;
    } else {
      closeTagManager();
    }
  }
}

function toggleTagManager() {
  if (manageTagEl.disabled) {
    return;
  }

  tagManagerEl.hidden = !tagManagerEl.hidden;
  manageTagEl.setAttribute("aria-label", tagManagerEl.hidden ? "Edit tag" : "Close tag editor");
  manageTagEl.dataset.tooltip = tagManagerEl.hidden ? "Edit tag" : "Close tag editor";
  manageTagEl.setAttribute("aria-expanded", String(!tagManagerEl.hidden));

  if (!tagManagerEl.hidden) {
    tagNameEl.value = tagFilterEl.value;
    tagNameEl.focus();
    tagNameEl.select();
  }
}

function closeTagManager() {
  tagManagerEl.hidden = true;
  manageTagEl.setAttribute("aria-label", "Edit tag");
  manageTagEl.dataset.tooltip = "Edit tag";
  manageTagEl.setAttribute("aria-expanded", "false");
}

async function renameSelectedTag(event) {
  event.preventDefault();
  const currentTag = normalizeTag(tagFilterEl.value);
  const nextTag = normalizeTag(tagNameEl.value);

  if (!currentTag || !nextTag) {
    showLibraryStatus("Enter a tag name.", true);
    return;
  }

  if (normalizeTagKey(currentTag) === normalizeTagKey(nextTag)) {
    closeTagManager();
    return;
  }

  pendingTagSelection = nextTag;
  try {
    await mutateLibrary({ type: "PHRASELET_UPDATE_TAG", tag: currentTag, replacement: nextTag });
  } catch (error) {
    pendingTagSelection = null;
    showLibraryStatus(error.message, true);
    return;
  }
  closeTagManager();
  showLibraryStatus(`Renamed ${currentTag} to ${nextTag}.`);
}

async function deleteSelectedTag() {
  const currentTag = normalizeTag(tagFilterEl.value);
  if (!currentTag) {
    return;
  }

  if (!window.confirm(`Remove the tag "${currentTag}" from every card?`)) {
    return;
  }

  pendingTagSelection = "";
  try {
    await mutateLibrary({ type: "PHRASELET_UPDATE_TAG", tag: currentTag, replacement: null });
  } catch (error) {
    pendingTagSelection = null;
    showLibraryStatus(error.message, true);
    return;
  }
  closeTagManager();
  showLibraryStatus(`Deleted tag ${currentTag}.`);
}

async function getCards() {
  const result = await chrome.storage.local.get(CARDS_KEY);
  return normalizeCardStatuses(result[CARDS_KEY]);
}

async function getBackupReminder() {
  const result = await chrome.storage.local.get(BACKUP_REMINDER_KEY);
  return normalizeBackupReminder(result[BACKUP_REMINDER_KEY]);
}

function normalizeBackupReminder(value) {
  if (!value || typeof value !== "object") {
    return {};
  }
  return {
    lastBackupAt: typeof value.lastBackupAt === "string" ? value.lastBackupAt : "",
    snoozedUntil: typeof value.snoozedUntil === "string" ? value.snoozedUntil : ""
  };
}

function renderBackupReminder() {
  backupReminderEl.hidden = selectionMode || !shouldShowBackupReminder(cards, backupReminder);
}

async function markBackupCreated() {
  backupReminder = createBackupState();
  await chrome.storage.local.set({ [BACKUP_REMINDER_KEY]: backupReminder });
  renderBackupReminder();
}

async function snoozeBackupReminder() {
  try {
    backupReminder = createSnoozedBackupState(backupReminder);
    await chrome.storage.local.set({ [BACKUP_REMINDER_KEY]: backupReminder });
    renderBackupReminder();
    showLibraryStatus("Backup reminder snoozed for one week.");
  } catch {
    showLibraryStatus("Could not snooze the backup reminder.", true);
  }
}

async function mutateLibrary(message) {
  const result = await chrome.runtime.sendMessage(message);
  if (!result?.ok) {
    throw new Error(result?.error || "Could not update the library");
  }
  return result;
}

function updateSelectedCard(cardId, operation, tag) {
  return mutateLibrary({ type: "PHRASELET_BULK_UPDATE_CARDS", cardIds: [cardId], operation, tag });
}

function toggleMenu(button) {
  const opening = menuButton !== button;
  closeMenu();
  if (!opening) return;
  closeBulkPanels();
  menuButton = button;
  button.setAttribute("aria-expanded", "true");
  const menu = button.nextElementSibling;
  menu.hidden = false;
  const bounds = menu.getBoundingClientRect();
  menu.classList.toggle("above", bounds.bottom > window.innerHeight && bounds.top > bounds.height + 110);
  menu.querySelector("button:enabled")?.focus({ preventScroll: true });
}

function showExportChoices(show) {
  libraryMenuEl.hidden = show;
  exportMenuEl.hidden = !show;
  exportCardsEl.setAttribute("aria-expanded", String(show));
  (show ? exportMenuEl.querySelector("button") : exportCardsEl).focus();
}

function closeMenu(restoreFocus = false) {
  if (!menuButton) return;
  const button = menuButton;
  menuButton = null;
  button.setAttribute("aria-expanded", "false");
  const menu = button.nextElementSibling;
  menu.hidden = true;
  menu.classList.remove("above");
  exportMenuEl.hidden = true;
  exportCardsEl.setAttribute("aria-expanded", "false");
  if (restoreFocus) button.focus();
}

async function exportFromMenu(event) {
  const button = event.target.closest("button[data-export-format]");
  if (!button) {
    return;
  }

  closeMenu();
  await downloadCards(cards, button.dataset.exportFormat, {
    completeBackup: button.dataset.exportFormat === "json"
  });
}

async function exportSelectedPhrases(format) {
  const selectedCards = getSelectedCards();
  await downloadCards(selectedCards, format, {
    completeBackup: format === "json" && selectedCards.length === cards.length,
    selected: true
  });
}

async function copySelectedPhrases() {
  const selectedCards = getSelectedCards();
  const text = createPlainTextExport(selectedCards);
  if (!text) {
    showLibraryStatus("Select at least one card to copy.", true);
    return;
  }

  try {
    await writeClipboardText(text);
    showLibraryStatus(`Copied ${selectedCards.length} ${selectedCards.length === 1 ? "snippet" : "snippets"}.`);
  } catch {
    showLibraryStatus("Could not copy the selected snippets.", true);
  }
}

async function exportBackupNow() {
  backupNowEl.disabled = true;
  try {
    await downloadCards(cards, "json", { completeBackup: true });
  } finally {
    backupNowEl.disabled = false;
  }
}

async function downloadCards(cardList, format, { completeBackup = false, selected = false } = {}) {
  if (!cardList.length) {
    showLibraryStatus("No saved cards to export.", true);
    return;
  }

  let file;
  try {
    file = createExportFile(cardList, format);
  } catch (error) {
    showLibraryStatus(error instanceof Error ? error.message : "Could not create the export.", true);
    return;
  }

  const blob = new Blob([file.content], { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `phraselet-${selected ? "selection" : "export"}-${dateStamp()}.${file.extension}`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  if (completeBackup && format === "json") {
    await markBackupCreated().catch(() => undefined);
  }
  showLibraryStatus(`Exported ${cardCount(cardList.length)} as ${file.label}.`);
}

function getSelectedCards() {
  return cards.filter((card) => selectedCardIds.has(card.id));
}

async function writeClipboardText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Keep the user-initiated fallback below for older extension contexts.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) {
    throw new Error("Clipboard unavailable.");
  }
}

async function importCards() {
  const [file] = importFileEl.files;
  importFileEl.value = "";

  if (!file) {
    return;
  }

  try {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      throw new Error("That file is larger than the 32 MB import limit.");
    }

    const payload = JSON.parse(await file.text());
    const importResult = await mutateLibrary({ type: "PHRASELET_IMPORT_CARDS", payload });
    showLibraryStatus(formatImportStatus(importResult));
  } catch (error) {
    const message = error instanceof SyntaxError
      ? "Import failed. Choose a valid Phraselet JSON file."
      : error instanceof Error ? error.message : "Import failed.";
    showLibraryStatus(message, true);
  }
}

function formatImportStatus({ added, updated }) {
  const parts = [];
  if (added) {
    parts.push(`${added} added`);
  }
  if (updated) {
    parts.push(`${updated} updated`);
  }
  return `Import complete: ${parts.join(", ")}.`;
}

function showLibraryStatus(message, isError = false, canUndo = false) {
  undoMoveEl.hidden = !canUndo;
  if (!canUndo) lastMove = null;
  const displayMessage = formatMicrocopy(message);
  libraryStatusEl.textContent = displayMessage;
  libraryStatusEl.classList.toggle("is-error", isError);
  if (canUndo) return;
  setTimeout(() => {
    if (libraryStatusEl.textContent === displayMessage) {
      libraryStatusEl.textContent = "";
      libraryStatusEl.classList.remove("is-error");
    }
  }, 2200);
}

function normalizeCardStatuses(cardList) {
  return Array.isArray(cardList)
    ? cardList.map((card) => ({ ...card, status: normalizeCardStatus(card?.status) }))
    : [];
}

function normalizeCardStatus(status) {
  return status === "archived" || status === "known" ? "archived" : "current";
}

function cardStatus(card) {
  return normalizeCardStatus(card?.status);
}

function formatMicrocopy(message) {
  return String(message ?? "").trim().replace(/[.!]+$/u, "");
}

function cardCount(count) {
  return count === 1 ? "1 card" : `${count} cards`;
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function hostnameFromUrl(value) {
  try {
    return new URL(value).hostname || value;
  } catch {
    return value;
  }
}

function safeSourceUrl(value) {
  try {
    const url = new URL(cleanText(value));
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : "";
  } catch {
    return "";
  }
}

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanMultilineText(value, maxLength) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

function normalizeTag(value) {
  return cleanText(value).slice(0, 40);
}

function normalizeTagKey(value) {
  return normalizeTag(value).toLowerCase();
}

function normalizeTags(tags, limit = 12) {
  if (!Array.isArray(tags)) {
    return [];
  }

  const seen = new Set();
  return tags.map(normalizeTag).filter((tag) => {
    const key = normalizeTagKey(tag);
    if (!key || seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  }).slice(0, limit);
}

function cardIdentity(card) {
  return `${cleanText(card.selectedText).toLowerCase()}\n${canonicalizeUrl(card.sourceUrl)}`;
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
