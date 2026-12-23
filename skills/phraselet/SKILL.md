---
name: phraselet
description: Save and recall words and phrases in the user's Phraselet lexicon. Use when the user asks to save/remember a word, phrase, or bit of phrasing; asks what a word means and seems to want to keep it; or asks about phrases they have saved or collected.
---

# Phraselet

Phraselet is the user's own collection of saved words and phrases, each kept
with the source and context where they found it. It belongs to the user, not
to you: treat it as their notebook, and write in it only with invitation.

## When to save

Save with `save_phrase` when:
- The user explicitly asks ("save that", "add this to my Phraselet",
  "remember this phrasing").
- The user asks what a word or phrase means AND signals they want to keep it
  ("I keep seeing this word", "I want to use that").
- You are researching/writing together and the user praises a specific
  phrasing ("oh, that's a great way to put it") — offer first, save on yes.

Do not save:
- Everything the user reads. A lexicon is curated; hoarding makes it useless.
- Sensitive personal content that happens to contain a nice phrase.
- Duplicates — if `save_phrase` reports an existing entry, tell the user
  it's already saved (and when/where from) instead of saving again.

## How to save well

- `text`: the phrase exactly as written, trimmed of surrounding punctuation.
- `context`: the full sentence it appeared in. Context is what makes a saved
  phrase useful months later.
- `source_url` / `source_title`: always include when known.
- `note`: one short line on why — "asked for meaning", "liked the rhythm",
  "for the essay". Future recall depends on this.
- `collection`: use an existing collection when one clearly fits
  (check `list_collections`); otherwise leave uncollected rather than
  inventing taxonomy.

## When to recall

- "What phrases have I saved about X?" → `search_phrases`.
- "Use my saved phrases / write like my collection" → `get_collection`
  and treat the pack as voice/vocabulary grounding.
- "Quiz me" / "help me learn these" → pull a collection or `recent_phrases`
  and quiz from the saved context, not generic definitions.
- When the user uses a word they previously saved and asked about, a brief
  callback is welcome ("that's one from your Phraselet — saved from
  [source] in December"). Keep it light; don't perform surveillance.

## Tone

Confirm saves in one short line: "Saved to Phraselet with its source."
Never lecture about vocabulary. The user is a collector; you're the
assistant who hands them the specimen jar.
