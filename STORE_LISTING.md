# Phraselet Chrome Web Store Listing — 0.2.0 submitted December 20, 2026

## Product details

Publisher: mpbagwell.dev

Support: [mpbagwell.dev@gmail.com](mailto:mpbagwell.dev@gmail.com)

Website: [Phraselet](https://poppyseedlabs.com/phraselet/) · [Support page](https://poppyseedlabs.com/phraselet/support/)

Privacy policy: [phraselet-cards.dreamingbigdreams.chatgpt.site/privacy/](https://phraselet-cards.dreamingbigdreams.chatgpt.site/privacy/)

Category: Tools

## Single purpose

Phraselet lets users save, organize and understand selected words and phrases from webpages in their original context. Users can request an explanation of a saved phrase on their device using Chrome’s built-in Gemini Nano model.

## Summary

Save words and phrases with their context. Get optional on-device explanations in Chrome.

## Submitted description

Phraselet lets you collect useful words and memorable phrases from across the web. Highlight text on a webpage, then save it with a keyboard shortcut, right-click, or the extension popup. Phraselet captures the phrase, nearby context, page title, and source link so you can remember what caught your attention—and where you found it.

Search your library, add notes and tags, and archive phrases for later. Export a JSON backup to restore your cards, or take them to other apps with Markdown and CSV.

Want help interpreting a saved English phrase? On supported devices, enable on-device explanations in Settings. Open AI explanation on a card and choose Explain in context. Chrome may need to download Gemini Nano. The model runs on your device when you ask, using the phrase and up to 1,200 characters of saved context. It can misread a passage, especially a short one. You can remove an explanation without changing your note.

Phraselet keeps your library in Chrome on this device. It requires no account and sends no saved text to a remote AI service.

## Longer description draft

Phraselet helps you keep the words and phrases worth returning to without interrupting your reading.

Highlight text on a webpage and save it with a keyboard shortcut, the extension popup, or Chrome's context menu. Phraselet keeps the selected text, nearby context, page title, and source URL together so the phrase still makes sense later.

Use Phraselet to:

- Search your saved phrases, notes, and source context
- Add notes and tags
- Collapse all cards for a compact overview, then expand them to see the details
- Archive phrases without deleting them, then restore them whenever needed
- Add or remove tags across selected cards and archive or restore them together
- Export a restorable JSON backup
- Take your library to notes apps and spreadsheets with Markdown and CSV
- Copy or export only the phrases you select

Want help interpreting a saved English phrase? On supported devices, enable on-device explanations in Settings and choose Explain in context on a card. Chrome may need to download Gemini Nano. The model runs locally only when you ask. It uses the phrase and up to 1,200 characters of saved context. AI can misread a passage, especially a short one. Keep, export or remove the explanation separately from your note.

Phraselet is local-first. The public version does not require an account, use analytics, show advertising, or send your phrase library to a remote service.

Your library is not trapped in Phraselet. Keep a complete JSON backup for restoration, move readable Markdown into your notes, open CSV in a spreadsheet, or copy a focused selection wherever you need it.

Selections longer than 500 characters are shortened at a word boundary.

## Permission explanations

### activeTab

Phraselet uses temporary access to the active page only after you explicitly save a selection.

### scripting

Phraselet reads the current selection and nearby context after a save action. This also lets capture continue to work on supported tabs that were already open when the extension was installed or updated.

### contextMenus

Phraselet adds **Save to Phraselet** to Chrome's context menu when text is selected.

### storage

Phraselet uses chrome.storage.local to persist saved phrases, source URLs and titles, context, notes, tags, optional on-device explanations, archive state, preferences, onboarding state, and backup-reminder timing. This data stays in the user’s local Chrome profile and is not transmitted to the developer or third parties.

## Privacy dashboard answers

Phraselet handles website content and web history data only to save the user-selected phrase, nearby context, page title, and source URL. Users can also ask Chrome to explain a phrase using the saved text and context on the device. The public version stores that information locally and does not transmit it to the developer or a third party. Export and clipboard actions occur only when the user explicitly invokes them.

Phraselet does not use collected information for advertising, creditworthiness, lending, or purposes unrelated to its single purpose. Humans do not read user data because Phraselet does not receive the locally stored library.

Certify compliance with the Chrome Web Store User Data Policy and Limited Use requirements after confirming the dashboard answers match the Nano candidate ZIP and published privacy policy.

## Visual asset plan

Prepared assets:

- `store-assets/screenshots/01-capture.png` — capture feedback on a webpage
- `store-assets/screenshots/02-library.png` — search, filters, notes, and tags
- `store-assets/screenshots/03-bulk-actions.png` — compact selection toolbar with copy, export, and deletion
- `store-assets/screenshots/04-portability.png` — JSON, Markdown, CSV, and backup reminder
- `store-assets/screenshots/05-collapsed.png` — compact library overview with Expand all
- `store-assets/promo-440x280.png` — small promotional image
- `assets/icon-128.png` — padded store icon
