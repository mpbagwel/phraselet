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
  enriched: "Explained",
  pending: "Thinking",
  needs_api_key: "Needs key",
  error: "Error"
};

const cardsEl = document.querySelector("#cards");
const countEl = document.querySelector("#card-count");
const searchEl = document.querySelector("#search");
const tagFilterEl = document.querySelector("#tag-filter");
const tagFilterLabelEl = document.querySelector("#tag-filter-label");
const viewFilterEl = document.querySelector("#view-filter");
const tagSuggestionsEl = document.querySelector("#tag-suggestions");
const manageTagEl = document.querySelector("#manage-tag");
const tagManagerEl = document.querySelector("#tag-manager");
const tagManagerFormEl = document.querySelector("#tag-manager-form");
const tagNameEl = document.querySelector("#tag-name");
const deleteTagEl = document.querySelector("#delete-tag");
const saveSelectionEl = document.querySelector("#save-selection");
const optionsEl = document.querySelector("#open-options");
const exportCardsEl = document.querySelector("#export-cards");
const exportMenuShellEl = document.querySelector("#export-menu-shell");
const exportMenuEl = document.querySelector("#export-menu");
const importCardsEl = document.querySelector("#import-cards");
const importFileEl = document.querySelector("#import-file");
const backupReminderEl = document.querySelector("#backup-reminder");
const backupNowEl = document.querySelector("#backup-now");
const backupLaterEl = document.querySelector("#backup-later");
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
let selectionMode = false;
let cardsCollapsed = false;
const cardUiState = new Map();
const selectedCardIds = new Set();
const openCardTagEditors = new Set();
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
      [...openCardTagEditors].forEach((id) => {
        if (!currentIds.has(id)) openCardTagEditors.delete(id);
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
  saveSelectionEl.disabled = true;
  setCaptureButtonLabel("Saving…");

  try {
    const result = await chrome.runtime.sendMessage({
      type: "PHRASELET_SAVE_ACTIVE_SELECTION"
    });

    setCaptureButtonLabel(result?.ok
      ? result.truncated ? "Shortened" : result.duplicate ? "Already saved" : "Saved"
      : "Save selection");
    if (!result?.ok) {
      showLibraryStatus(result?.error || "Could not save the selection.", true);
    } else if (result.truncated) {
      showLibraryStatus(`Saved a shortened selection (${MAX_PHRASE_LENGTH}-character limit).`);
    }
  } catch {
    setCaptureButtonLabel("Save selection");
    showLibraryStatus("Could not reach Phraselet. Reload the extension and try again.", true);
  } finally {
    saveSelectionEl.disabled = false;
    setTimeout(() => {
      setCaptureButtonLabel("Save selection");
    }, 1200);
  }
});

optionsEl.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

exportCardsEl.addEventListener("click", toggleExportMenu);
exportMenuEl.addEventListener("click", exportFromMenu);
document.addEventListener("click", closeExportMenuFromOutside);
document.addEventListener("keydown", closeExportMenuWithKeyboard);

importCardsEl.addEventListener("click", () => {
  importFileEl.click();
});

importFileEl.addEventListener("change", importCards);
toggleSelectionEl.addEventListener("click", toggleSelectionMode);
toggleCardsEl.addEventListener("click", () => {
  cardsCollapsed = !cardsCollapsed;
  renderCardsView();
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

cardsEl.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const { action, id } = button.dataset;

  if (action === "toggle-tag-editor") {
    const form = button.closest("[data-card-id]").querySelector('form[data-action="add-tag"]');
    form.hidden = !form.hidden;
    button.setAttribute("aria-expanded", String(!form.hidden));
    button.querySelector(".disclosure-symbol").textContent = form.hidden ? "+" : "−";
    if (form.hidden) openCardTagEditors.delete(id);
    else {
      openCardTagEditors.add(id);
      form.elements.namedItem("tag").focus();
    }
    return;
  }

  if (action === "toggle-panel") {
    toggleCardPanel(button);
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
      await deleteCard(id);
    }

    if (action === "toggle-archive") {
      const card = cards.find((candidate) => candidate.id === id);
      if (card) {
        await updateSelectedCard(id, cardStatus(card) === "archived" ? "restore" : "archive");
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
      await saveCardEdits(form);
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
      if (openCardTagEditors.has(card.id)) currentInput.focus();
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
  closeExportMenu();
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

function focusCard(id) {
  searchEl.value = "";
  tagFilterEl.value = "";
  const focusedCard = cards.find((card) => card.id === id);
  viewFilterEl.value = focusedCard ? cardStatus(focusedCard) : "current";
  closeTagManager();
  render();

  const cardEl = [...cardsEl.querySelectorAll("[data-card-id]")]
    .find((candidate) => candidate.dataset.cardId === id);
  if (!cardEl) {
    return;
  }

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
    const panels = [...cardEl.querySelectorAll("[data-panel-id]")]
      .filter((panel) => !panel.hidden).map((panel) => panel.dataset.panelId);
    const id = cardEl.dataset.cardId;
    if (Object.keys(edits).length || tagValue || panels.length) cardUiState.set(id, { edits, tagValue, panels });
    else cardUiState.delete(id);
  });
}

function restoreCardUiState() {
  cardsEl.querySelectorAll("[data-card-id]").forEach((cardEl) => {
    const state = cardUiState.get(cardEl.dataset.cardId);
    if (!state) return;
    const form = cardEl.querySelector('form[data-action="edit-card"]');
    Object.entries(state.edits).forEach(([name, value]) => {
      const field = form?.elements.namedItem(name);
      if (field) field.value = value;
    });
    const tagInput = cardEl.querySelector('form[data-action="add-tag"] input');
    if (tagInput) tagInput.value = state.tagValue;
    cardEl.querySelectorAll('button[data-action="toggle-panel"]').forEach((button) => {
      if (state.panels.includes(button.dataset.panel)) toggleCardPanel(button);
    });
  });
}

function renderCardsView() {
  cardsEl.classList.toggle("is-collapsed", cardsCollapsed);
  toggleCardsEl.textContent = cardsCollapsed ? "Expand all" : "Collapse all";
  toggleCardsEl.setAttribute("aria-label", cardsCollapsed ? "Expand all cards" : "Collapse all cards");
  toggleCardsEl.setAttribute("aria-expanded", String(!cardsCollapsed));
  toggleCardsEl.disabled = cards.length === 0;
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
  if (!cards.length) {
    closeExportMenu();
  }
  renderBackupReminder();
  renderBulkActions(visibleCards);
  renderCardsView();

  if (!visibleCards.length) {
    cardsEl.innerHTML = emptyState(query, selectedTag, selectedStatus);
    return;
  }

  cardsEl.innerHTML = visibleCards.map(renderCard).join("");
  restoreCardUiState();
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
    : showExplanation ? STATUS_LABELS[ai.status] || "" : "";
  const statusClass = isArchived
    ? "archived"
    : showExplanation && Object.hasOwn(STATUS_LABELS, ai.status) ? ai.status : "";
  const statusBadge = status
    ? `<span class="status-badge status-${statusClass}">${escapeHtml(status)}</span>`
    : "";
  const enrichmentPanel = showExplanation ? renderUnderstanding(card, understandPanelId) : "";
  const sourceUrl = safeSourceUrl(card.sourceUrl);
  const sourceLabel = cleanText(card.sourceTitle || hostnameFromUrl(sourceUrl));
  const source = sourceUrl
    ? `<a class="source-link" href="${escapeAttribute(sourceUrl)}" target="_blank" rel="noreferrer">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8"/><path d="M18 13v6H5V6h6"/></svg>
        <span>${escapeHtml(sourceLabel)}</span>
      </a>`
    : sourceLabel ? `<span class="source-label">${escapeHtml(sourceLabel)}</span>` : "";
  const tags = renderTags(card, cardId);
  const tagFormId = disclosureId(card.id, "add-tag");
  const tagEditorOpen = openCardTagEditors.has(card.id);
  const note = card.note
    ? `<p class="card-note" data-card-details><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg><span class="sr-only">Note: </span><span class="card-note-text">${escapeHtml(card.note)}</span></p>`
    : "";
  const relatedPhrases = renderRelatedPhrases(card, relatedPanelId);
  const editor = renderCardEditor(card, cardId, editPanelId);
  const contextText = cleanText(card.contextText);
  const context = contextText && contextText !== cleanText(card.selectedText)
    ? `<div id="${contextPanelId}" class="card-disclosure-panel source-context" data-panel-id="context" hidden><p>${escapeHtml(card.contextText)}</p></div>`
    : "";
  const isSelected = selectedCardIds.has(card.id);
  const selector = selectionMode
    ? `<label class="card-selector">
        <input data-action="select-card" data-id="${cardId}" type="checkbox" ${isSelected ? "checked" : ""}>
        <span class="sr-only">Select ${escapeHtml(card.selectedText)}</span>
      </label>`
    : "";

  return `
    <article class="phrase-card ${isArchived ? "is-archived" : ""} ${isSelected ? "is-selected" : ""}" data-card-id="${cardId}">
      <div class="card-header">
        <div class="card-title-row">
          ${selector}
          <h2>${escapeHtml(card.selectedText)}</h2>
        </div>
        ${statusBadge}
      </div>
      ${note}
      ${tags}
      <div class="card-disclosures" data-card-details>
        <div class="card-disclosure-controls">
          ${enrichmentPanel ? renderDisclosureControl("understand", "AI explanation", understandPanelId) : ""}
          ${context ? renderDisclosureControl("context", "Context", contextPanelId) : ""}
          ${renderDisclosureControl("edit", "Edit", editPanelId)}
          <button class="add-tag-toggle" data-action="toggle-tag-editor" data-id="${cardId}" type="button" aria-expanded="${tagEditorOpen}" aria-controls="${tagFormId}"><span class="disclosure-symbol" aria-hidden="true">${tagEditorOpen ? "−" : "+"}</span>Add tag</button>
          ${relatedPhrases ? renderDisclosureControl("related", "Related", relatedPanelId) : ""}
        </div>
        <div class="card-disclosure-panels">
          ${enrichmentPanel}
          ${context}
          ${editor}
          ${renderCardTagEditor(card, cardId, tagFormId)}
          ${relatedPhrases ? relatedPhrases.panel : ""}
        </div>
      </div>
      <footer class="card-footer" data-card-details>
        <div>${source}</div>
        <div class="card-actions">
          <button data-action="toggle-archive" data-id="${cardId}" type="button">${isArchived ? "Restore" : "Archive"}</button>
          <button class="delete-action" data-action="delete" data-id="${cardId}" type="button">Delete</button>
        </div>
      </footer>
    </article>
  `;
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
    <section id="${panelId}" class="card-disclosure-panel understanding-panel" data-panel-id="understand" aria-label="AI explanation" hidden>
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
    >${escapeHtml(tag)} <span aria-hidden="true">x</span></button>
  `).join("");

  return tagButtons ? `<div class="tag-controls" role="group" aria-label="Tags">${tagButtons}</div>` : "";
}

function renderCardTagEditor(card, cardId, formId) {
  return `
    <form id="${formId}" class="card-tag-editor card-disclosure-panel" data-action="add-tag" data-id="${cardId}" ${openCardTagEditors.has(card.id) ? "" : "hidden"}>
      <input name="tag" type="text" maxlength="40" placeholder="Tag name" aria-label="Add a tag to ${escapeAttribute(card.selectedText)}" list="tag-suggestions" autocomplete="off">
      <button type="submit" data-tooltip="Add tag" aria-label="Add tag">+</button>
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
        <button class="primary-button" type="submit">Save changes</button>
      </form>
      ${FEATURES.aiEnrichment && hasSavedExplanation(card.ai) && card.ai.status !== "pending"
        ? `<button class="text-button" data-action="clear-explanation" data-id="${cardId}" type="button">Remove AI explanation</button>` : ""}
    </div>
  `;
}

function renderDisclosureControl(panel, label, panelId) {
  const help = {
    edit: "Edit snippet, note, source title, and context",
    understand: "Show meaning in context and explanation controls",
    related: "Show cards with shared tags",
    context: "Show the surrounding text saved from the source"
  };
  return `
    <button data-action="toggle-panel" data-panel="${panel}" type="button" aria-expanded="false" aria-controls="${panelId}" ${help[panel] ? `data-tooltip="${help[panel]}"` : ""}>
      <span class="disclosure-symbol" aria-hidden="true">+</span>${label}
    </button>
  `;
}

function disclosureId(cardId, panel) {
  const token = String(cardId).replace(/[^a-zA-Z0-9_-]/g, "-");
  return `card-${token}-${panel}`;
}

function toggleCardPanel(button) {
  const cardEl = button.closest("[data-card-id]");
  const panelEl = [...cardEl.querySelectorAll("[data-panel-id]")]
    .find((candidate) => candidate.dataset.panelId === button.dataset.panel);

  if (!panelEl) {
    return;
  }

  const isOpen = panelEl.hidden;
  panelEl.hidden = !isOpen;
  button.setAttribute("aria-expanded", String(isOpen));
  if (button.dataset.tooltip) {
    button.dataset.tooltip = button.dataset.tooltip.replace(/^(Show|Hide) /, isOpen ? "Hide " : "Show ");
  }
  button.querySelector(".disclosure-symbol").textContent = isOpen ? "−" : "+";
}

function emptyState(query, selectedTag, selectedStatus) {
  const filtered = query || selectedTag || selectedStatus !== "current";
  const hasCards = cards.length > 0;
  const heading = !hasCards
    ? "Save what made you pause"
    : filtered ? "No matches" : "No current cards";
  const copy = !hasCards
    ? "Highlight text on a webpage, then use your Phraselet shortcut or right-click and choose “Save to Phraselet”."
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
  const tags = normalizeTags(cards.flatMap((card) => card.tags || []))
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
  tagFilterLabelEl.textContent = selectedTag || "All tags";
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

async function deleteCard(id) {
  await updateSelectedCard(id, "delete");
}

function toggleExportMenu() {
  closeBulkPanels();
  const shouldOpen = exportMenuEl.hidden;
  exportMenuEl.hidden = !shouldOpen;
  exportCardsEl.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen) {
    setTimeout(() => exportMenuEl.querySelector("button")?.focus(), 0);
  }
}

function closeExportMenu() {
  exportMenuEl.hidden = true;
  exportCardsEl.setAttribute("aria-expanded", "false");
}

function closeExportMenuFromOutside(event) {
  if (!exportMenuShellEl.contains(event.target)) {
    closeExportMenu();
  }
}

function closeExportMenuWithKeyboard(event) {
  if (event.key === "Escape" && !exportMenuEl.hidden) {
    closeExportMenu();
    exportCardsEl.focus();
  }
}

async function exportFromMenu(event) {
  const button = event.target.closest("button[data-export-format]");
  if (!button) {
    return;
  }

  closeExportMenu();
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

function showLibraryStatus(message, isError = false) {
  const displayMessage = formatMicrocopy(message);
  libraryStatusEl.textContent = displayMessage;
  libraryStatusEl.classList.toggle("is-error", isError);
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

function setCaptureButtonLabel(label) {
  const labelEl = saveSelectionEl.querySelector("span");
  if (labelEl) {
    labelEl.textContent = label;
  }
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

function normalizeTags(tags) {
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
  }).slice(0, 12);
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
