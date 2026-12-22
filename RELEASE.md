# Phraselet Release Checklist

## 0.3.1 — December 22, 2026

- Highlight text on a webpage, open Phraselet and click **Capture selection**. The popup stays open and briefly highlights the new card when it matches the current view. Search and filters stay in place.
- Choose **All tags** beside **Current** to filter by tag independently of search. Tag backgrounds, labels, source titles and secondary text have stronger contrast.
- Clarified how to capture and find phrases, how AI explanations work and when to back up a collection. Updated the welcome guide, settings, empty library, [listing](STORE_LISTING.md) and [popup screenshots](store-assets/upload/README.md).

**Store build** — `phraselet-nano-0.3.1.zip` from `npm run package:nano`. SHA-256 `b8b04fb70ea9cf6ddd17fbec2adc9190c2bee30f28853f4048d72b2bc25f73a8`. Permissions and storage format are unchanged.

**Validation** — All 77 tests passed. Chrome for Testing verified toolbar capture on a sample page, the temporary highlight, duplicate and empty selections, filtered capture, tag editing and the 430 px layout. All five store screenshots were regenerated from the Nano build. The Welcome and Settings labels sit beside the Phraselet logo and fit at six widths from 320 to 1280 px. **Open settings** opened the preferences page. Both after-save choices persisted across reloads. An unpacked upgrade from the submitted 0.3.0 ZIP preserved current and archived cards, notes, tags, onboarding state and preferences. AI generation used a simulated model. Store-managed updates remain unverified.

## 0.3.0 — Excerpt · December 21, 2026

- Browse a compact library with a new bookmark icon, quieter tags and underlined sources. Expand a phrase to see it highlighted in its original passage.
- Switch between the passage and an optional on-device explanation. Use the entry menu for editing, tagging, related phrases, archiving or deletion. Archive and restore support undo. Deletion requires confirmation.
- Find backups, imports and settings in the library menu. The tag filter now lists tags across the full library.
- Refresh the [store description](STORE_LISTING.md), [five screenshots, icon and promo tile](store-assets/upload/README.md). The opening example uses fictional text and an illustrative explanation.

**Store build** — `phraselet-nano-0.3.0.zip` from `npm run package:nano`. SHA-256 `d5f8e4da7bbb0ea8643b098d92ca8c40a472e4ddc6644ab45d461b98e499e317`. Permissions, storage format and AI provider are unchanged from 0.2.0.

**Validation** — All 74 tests passed. Chrome for Testing preserved both current and archived cards, tags, notes, onboarding state and preferences through an unpacked upgrade from the submitted 0.2.0 ZIP. Verified the 430 px popup, editing, tag and archive actions, JSON backup, Markdown and CSV exports, and the unavailable-device message. Model setup, generation, cancellation and removal used a simulated model. A live model in the installed extension and a store-managed update remain unverified.

## 0.2.0 — Gemini Nano · Submitted December 20, 2026

**Pending review at submission.** The [Chrome Web Store dashboard](https://chrome.google.com/u/1/webstore/devconsole/2aad3d87-ca97-46a9-a156-bd09c30626d6/hpkpdkhoflhmabngfmaboicnlonnmnkp/edit/status) confirmed receipt with automatic publication selected. Version 0.1.3 remained public.

Submitted `phraselet-nano-0.2.0.zip` from `npm run package:nano`. SHA-256 `7a9902aae43198a81e1688018aec4801b0d0bc0ecde3a460e8d287d48eb42c6a`. Local copies of the exact upload, checksum and Poppy Seed Labs deployment ZIP are in `dist/submitted/0.2.0/` outside Git. The default packaging command still builds the separate AI-free variant. The AI development ZIP includes OpenAI and must stay internal.

### What changed

- On-device explanations default to off. Settings checks for support and offers an explicit model download when necessary. Chrome manages [device eligibility and model availability](https://developer.chrome.com/docs/ai/prompt-api).
- On supported devices, turn on explanations in Settings and save preferences. Open **AI explanation** on a saved card, review the local input and choose **Explain in context**. No cloud fallback or new permissions.
- One possible meaning is saved separately from notes. Cards missing distinct surrounding text ask for context in Edit. Changing the source wording clears an outdated interpretation. Cancellation, removal, JSON backup and restore are supported.

### Candidate validation

- [x] Run `npm run check`. All 71 tests passed, including package boundaries, opt-in, model errors, cancellation, stale responses, import and interrupted requests.
- [x] Exercise a clean install in Chrome for Testing 151 and reload the unpacked 0.1.3 base build in place with the same extension ID. Confirm cards, notes, tags, archive state, onboarding and capture preferences survive. Replacing unpacked files without reloading can retain the old worker.
- [x] Check native unavailable-device handling, then simulate download and generation in the test profile. Verify the 430 px popup, cancellation, closing the popup during generation, persistence and removal.
- [x] Exercise the candidate provider directly in Chrome 159 using the 32 synthetic cases from `eval/cases.mjs`. With the model already downloaded, 29 contextual cases returned text (median 1.40 s, slowest 2.81 s). Cases 05, 25 and 26 were blocked as intended for absent or repeated context. This measured completion and latency, not a quality pass rate.
- [ ] Test actual model download and generation through the packaged extension on an eligible device. Verify offline use, keyboard capture, crash recovery, and unsupported Chrome versions. The real model run used a local page. The packaged worker had no model available in its isolated test profile.
- [ ] Continue reviewing ambiguous and technical phrases. Nano acknowledged the ambiguity of “sanction” but overcommitted on “crane” and “duck”, missed a regional use of “table the motion” and explained “margin” imprecisely.
- [x] Publish and verify the [store-linked privacy policy](https://phraselet-cards.dreamingbigdreams.chatgpt.site/privacy/), [Poppy Seed Labs policy](https://poppyseedlabs.com/phraselet/privacy/) and [support page](https://poppyseedlabs.com/phraselet/support/).
- [x] Update the [listing](STORE_LISTING.md), single purpose and storage justification. Confirm Web history and Website content disclosures, upload the Nano build and submit for automatic publication after review.
- [x] Verified [the public listing](https://chromewebstore.google.com/detail/phraselet/hpkpdkhoflhmabngfmaboicnlonnmnkp) and dashboard showed 0.2.0 published on December 21, 2026. A store-managed upgrade from 0.1.3 was not verified.

## 0.1.3 — October 18, 2026

- Expand or collapse all cards to switch between detailed reading and a compact overview. Unsaved edits and tag drafts stay intact during the popup session.
- Manage selected cards with a compact toolbar: apply tag changes together, archive or restore, copy snippets, export, or delete.
- Keep card actions in a consistent order: Context, Edit, Add tag, Related. Added tags stay beside the snippet, and the tag input stays open for repeated additions.
- Simplified tag filters and editing, clarified labels, and made hover hints selective with a short delay.
- Refined note styling, chevrons, control spacing, and keyboard focus borders; gently lightened the library panel while preserving readable contrast.
- Refreshed store copy and screenshots, including the collapsed library view.

Validation: 48 automated tests, syntax checks, and Base/AI development package-boundary checks passed. Isolated Chromium extension checks covered bulk actions, collapse/expand and draft preservation, toolbar layout, and panel contrast. Store screenshots use the shipping popup with example data. Physical shortcut capture, an installed-extension update, and oldest-supported/current-stable Chrome checks remain on the submission checklist below.

Store upload artifact: `dist/phraselet-base-0.1.3.zip`. Release tag: `phraselet-0.1.3`.

## 0.1.2 — October 9, 2026

- Refined popup controls, search and card-count copy, tag editing, and export scope.
- Fixed toolbar icon transparency for dark browser themes and sharpened the settings icon.
- Suppressed surrounding context when it repeats the saved text.
- Updated welcome and settings copy, added page badges, and removed the single settings-section number.
- Fixed joined heading words and page overflow when resizing; adjusted shortcut cards for narrow windows.
- Displayed the default shortcut as **Option+Shift+P**, preserved custom assignments, and added guidance when Chrome reports no assigned shortcut. The manifest default remains `Alt+Shift+P` (`Option+Shift+P` on macOS).
- Added persistent preference-save errors and allowed retry without losing unrelated settings.

Validation: 45 automated tests, syntax checks, and base/AI development package-boundary checks passed. Browser previews verified both pages from 320–1100 pixels wide, shortcut setup links, and preference-save failure/retry behavior using mocked Chrome APIs. These checks do not confirm physical keyboard capture or an installed-extension update.

Store upload artifact: `dist/phraselet-base-0.1.2.zip`.

## 0.1.3 submission checklist (historical)

- [x] Set the publisher name to Phraselet and the support contact to `mpbagwell.dev@gmail.com`.
- [x] Publish `PRIVACY.md` at a stable public URL and add that URL to the store listing.
- [x] Confirm the upload is the base artifact and contains no AI provider or third-party host permission.
- [ ] Complete Chrome Web Store privacy disclosures for locally saved content and gesture-scoped page access.
- [x] Prepare store copy and permission explanations in `STORE_LISTING.md`.
- [x] Supply at least one full-bleed 1280×800 or 640×400 screenshot.
- [x] Supply a 440×280 small promotional image.
- [x] Verify the 128×128 store icon uses a 96×96 mark with 16 pixels of transparent padding.
- [ ] Test a clean install and update on the oldest supported Chrome version and current stable Chrome.
- [ ] Verify capture on ordinary pages, iframes, text inputs, and protected Chrome pages (which should fail gracefully).
- [ ] Verify JSON import, JSON/Markdown/CSV export, selected-phrase copy/export, backup reminders, current/archived views, bulk actions, onboarding, and keyboard shortcuts.
- [x] Run `npm run check` from a clean checkout.
- [x] Run `npm run package:base` and inspect the generated ZIP before upload.
- [x] Increment `version` in both `manifest.json` and `package.json` for the 0.1.3 upload.

## 0.1.3 store positioning

Single purpose: Save and organize selected words and phrases from webpages with their source context.

Suggested category: Education.

Permission explanations:

- `activeTab`: Temporarily access the active page only after the user invokes Phraselet.
- `scripting`: Read the current selection and nearby context after that user action, including on tabs that were already open when the extension was installed or updated.
- `contextMenus`: Add the **Save to Phraselet** action to Chrome's selection context menu.
- `storage`: Keep the phrase library and preferences locally in Chrome.

## 0.1.3 release package

`npm run package:base` creates `dist/phraselet-base-<version>.zip` with only these runtime files and directories. `npm run package:ai-dev` creates a separate internal build with the enrichment provider and OpenAI host permission. This experimental development artifact is not a publicly supported edition or a store-submission package; its data handling is documented in [PRIVACY-AI.md](PRIVACY-AI.md).

- `manifest.json`
- `popup.html`, `options.html`, and `onboarding.html`
- `src/`
- `assets/`

Exclude tests, repository metadata, documentation, and local development files.

## September 13, 2026 hardening run

- All 29 automated checks passed.
- `dist/phraselet-base-0.1.0.zip` contains no enrichment modules, provider references, or third-party host permission.
- `dist/phraselet-ai-dev-0.1.0.zip` contains the optional enrichment modules and OpenAI host permission as an internal-only build.
- Store screenshots are 1280×800, the promotional image is 440×280, and the store icon is 128×128 with a centered 96×96 mark.
- The public site, privacy policy, and support page are published at `https://phraselet-cards.dreamingbigdreams.chatgpt.site`.

## Portability behavior

- JSON is the lossless, restorable backup format.
- Markdown and CSV are portable export formats and are not imported back into Phraselet.
- Bulk-selection mode can copy phrase text or export the selected records only.
- Libraries with at least 10 phrases receive a reminder after 30 days without a complete JSON backup; **Later** snoozes it for seven days.

## September 14, 2026 data-integrity hardening

- All 39 automated checks passed, including popup message routing, a JSON backup larger than the former 5 MiB import limit, and overlapping captures, edits, imports, tags, archive changes, and deletions.
- Import files can be up to 32 MiB; normalized libraries retain the 5,000-phrase and 8 MiB safeguards. Failed over-limit imports leave existing cards unchanged.
- All library mutations use the background write queue. Popup edits send changed fields only, and a stale edit cannot resurrect a deleted card.
- Importing does not reset the complete-backup reminder, because a partial import is not a backup of the merged library.
- Base and AI development packages were rebuilt. These are automated Node/VM checks, not a completed Chrome runtime smoke test. Before release, reload the unpacked extension and verify a large-backup restore plus a capture while the popup is open.

## Library lifecycle

- New and previously learning phrases appear in the **Current** view.
- Previously known phrases migrate to **Archived** so existing organization is preserved.
- Users can archive and restore individual cards or a bulk selection without deleting them.
- Complete backups include both current and archived cards; schema versions 1 and 2 remain importable.
