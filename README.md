# Phraselet for Chrome

Save quotes, words and phrases as you read in Chrome. Phraselet keeps the surrounding passage and a link to the source. If you forget the exact wording, search for a few words you remember from the passage.

**[Install Phraselet from the Chrome Web Store](https://chromewebstore.google.com/detail/phraselet/hpkpdkhoflhmabngfmaboicnlonnmnkp)** · [Watch the 40-second demo on YouTube](https://www.youtube.com/watch?v=aEAzCf3sJFE)

Your library stays in your Chrome profile on this device. No account required. Phraselet works on macOS, Windows and Linux.

[![Watch the Phraselet demo on YouTube](store-assets/demo/phraselet-demo-thumbnail.png)](https://www.youtube.com/watch?v=aEAzCf3sJFE)

## Using Phraselet

1. Highlight a word or phrase on a regular webpage.
2. Open Phraselet and click **Capture selection**. You can also press `Alt+Shift+P` (`Option+Shift+P` on macOS) or right-click and choose **Save to Phraselet**. You can change the shortcut in Phraselet's **Settings → Change shortcut**.
3. In the popup, use **All tags** to filter your library by tag. Expand a phrase to read it in context. The card’s **⋯** menu contains editing, tagging and archive actions.
4. Use **⋯** beside **Capture selection** to expand or collapse all visible cards, import, export or open settings.

Selections over 500 characters are shortened at the nearest word boundary before they're saved.

Cards are stored in `chrome.storage.local` on your machine. Phraselet accesses page content only when you invoke a save action. It doesn't install a persistent script on every site.

## Feature set

Phraselet's feature set includes:

- Context-menu capture for highlighted text
- Source title, URL, and nearby context capture
- Duplicate-aware capture and import
- Local card library with editable notes, tags, filtering, and related phrases
- A Current default view plus **Archived** and **All cards** views
- Single-card and bulk archive and restore controls
- Bulk selection for tagging, archiving, export, copy, and deletion
- Tag autocomplete, rename, and delete controls
- Restorable, versioned JSON backups plus export-only Markdown and CSV formats
- Copy or export only the phrases selected in bulk mode
- A quiet backup reminder when a library of at least 10 phrases goes 30 days without a complete JSON backup. **Later** snoozes it for seven days
- Configurable confirmation or popup after saving
- First-install welcome guide with capture and data-handling details
- Gesture-scoped page access, bounded capture and import data, and restricted extension storage
- No backend service required

### Importing and exporting

JSON is Phraselet's lossless backup format. Phraselet accepts compatible schema versions 1–3. You can also export your library as Markdown or CSV, but can't import them back into Phraselet.

JSON imports accept files up to 32 MiB to accommodate formatted backups. The merged library still follows the 5,000-phrase and 8 MiB safeguards. Importing merges into the latest library and doesn't reset the complete-backup reminder. Captures, edits, tags, imports, archive changes, and deletions share a background write queue so that overlapping operations don't overwrite unrelated changes.

## Load from source for development

1. In Chrome, visit `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select this repository folder for the base build. For the 0.3.1 store build, first run `npm run package:nano` and select `dist/phraselet-nano` instead. Use a separate Chrome profile for testing.

## Packaging

Run `npm run package:nano` to create `dist/phraselet-nano-0.3.1.zip`. This build uses Chrome’s built-in Gemini Nano on supported devices. It adds no host permissions or API credentials. See [release checks](RELEASE.md) before submission.

1. In Settings, look for **AI explanations**. If Chrome offers a model download, start it and leave settings open until it finishes.
2. Choose **On** and save preferences. This feature defaults to off. Saving and editing never run the model.
3. Expand a saved English phrase and choose **AI explanation > Explain in context**. If the card has no surrounding text, add it under **⋯ > Edit** first.
4. Check the suggested reading against the source. Cancel while working or use **⋯ > Edit > Remove AI explanation** to discard the result. Changing the phrase or context clears its previous explanation. Turning the feature off keeps saved results readable.

`npm run package` still builds the AI-free base variant. The internal OpenAI build and local comparison tool remain separate.

### Internal contextual-understanding prototype

Run `npm run eval:ai` to compare Gemini Nano and OpenAI on 32 synthetic cases in a standalone [local evaluation](AI-PROTOTYPE.md#side-by-side-evaluation).

Run `npm run package:ai-dev`, then load the unpacked `dist/phraselet-ai-dev` directory through Chrome's **Load unpacked** control. Use a separate Chrome profile if you want a disposable test library. This is an internal development build, not a store release.

1. Open **Settings**, enter your own OpenAI API key, and save. API usage may incur charges.
2. Save a phrase with nearby context. Capture and editing don't make AI requests.
3. Open the card's **AI explanation** panel. Review **Text shared with the provider**, then choose **Explain in context**.
4. Review **Meaning in context**, **Plain meaning**, and an optional **Generated example**. Interpretations may be mistaken,  while missing context is explicitly identified.
5. Use **⋯ > Edit > Remove AI explanation** to keep only the original card, or **Cancel explanation** while a request is pending. Editing the phrase or context clears the explanation without requesting a replacement.

The prototype sends only the phrase and up to 1,200 characters of saved context. See [AI privacy notes](PRIVACY-AI.md) and the [manual evaluation guide](AI-PROTOTYPE.md).

## Development checks

Run `npm run check` to syntax-check the extension scripts and execute the automated tests. The same command runs in GitHub Actions.

## Project documents

- [RELEASE.md](RELEASE.md): Tracks the Chrome Web Store submission checklist and manual testing still required.
- [STORE_LISTING.md](STORE_LISTING.md): Contains the prepared listing copy and permission disclosures.
- [PRIVACY.md](PRIVACY.md): The policy for the public base build.

The [Phraselet website](https://poppyseedlabs.com/phraselet) hosts the public [privacy policy](https://poppyseedlabs.com/phraselet/privacy/) and [support page](https://poppyseedlabs.com/phraselet/support/).

## License

Phraselet is available under the [MIT License](LICENSE).
