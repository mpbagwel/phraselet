# Phraselet AI Development Build Privacy Notes

Last updated: November 1, 2026

This document applies only to Phraselet's internal AI development build. It does not apply to the public Chrome Web Store release described in `PRIVACY.md`.

The AI development build stores the same local phrase-library information as the public build, plus an optional OpenAI API key and generated explanations. The API key is stored in Chrome's local extension storage on the device.

Only when you choose **Explain in context** or **Explain again** in a card's **Understand** panel, the extension sends the saved phrase (up to 500 characters) and up to 1,200 characters of saved nearby context directly to OpenAI's API. A preview shows the exact phrase and context before the request. Saving a card, editing it, opening the panel, or adding a key does not trigger a request.

The extension does not send the source title, hostname, URL, notes, tags, complete library, or unrelated browsing history. It does not fetch the source page for enrichment. Requests specify `store: false`, disabling response storage for later retrieval; this does not promise zero retention by the provider.

OpenAI processes submitted data under its applicable terms and privacy policies. Requests use the user's API account and may incur charges. Generated explanations are labeled as AI interpretations, may be mistaken, and are stored locally separately from the original capture and personal note. JSON backups and Markdown/CSV exports can include these explanations.

Users can remove the stored API key in Settings, cancel an in-flight explanation, or remove a saved explanation without deleting the phrase. Cancellation attempts to stop the request and prevents its result from being saved; it cannot retract text already sent or guarantee that the provider avoids processing or billing it. Editing the phrase or context clears its existing explanation and cancels its in-flight request; the user must explicitly request a new one.

Questions about this development build can be sent to [mpbagwell.dev@gmail.com](mailto:mpbagwell.dev@gmail.com).
