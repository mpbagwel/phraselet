# Phraselet MCP Server — Spec Draft v0.1

The [read-only prototype](../../mcp/README.md) works with a JSON export. The live bridge, writes, collections and distribution plans below are proposals.

*Drafted Dec 23, 2026. Goal: make Phraselet the user's own lexicon that any agent can read and write — portable across models, owned by the person, local-first by default.*

## Why

Agents browse, read, and summarize on people's behalf, but what they save lands in the agent's memory, not the user's. Phraselet already solves "save a word or phrase with its source and find it later" for humans in Chrome. An MCP server gives every MCP-capable agent (Claude, Cursor, Muse, others) the same ability, turning "save that phrasing to my Phraselet" into a sentence people say to their agent. Distribution through every agent at once, listed in MCP registries while they're still uncrowded.

## Architecture options

Phraselet today is a local-first Chrome extension; data lives in extension storage. An MCP server is a separate process, so the bridge is the design decision:

1. **Local companion (recommended for v1).** A tiny native-messaging host / local daemon the extension syncs to. The MCP server (stdio) talks to the daemon over a localhost socket or a shared SQLite/JSON file in a well-known directory (e.g. `~/.phraselet/`). No cloud, no account — preserves the local-first promise.
2. **File-based.** Extension exports/imports a `phraselet.json` in a user-chosen folder; MCP server reads/writes that file. Simplest, but sync is manual and conflict-prone.
3. **Optional cloud sync (later).** Account-based sync so agents on other machines can reach the lexicon. Only as an opt-in; never required.

Start with (1): `npx phraselet-mcp` for the server, one-time pairing from the extension's settings page (paste a local token or click "connect" via native messaging).

## Tools

### `save_phrase`
Save a word or phrase with context.
- `text` (required): the word/phrase as it appeared
- `source_url`, `source_title`: where it was found
- `context`: surrounding sentence/excerpt
- `note`: why it was saved (agent-supplied, e.g. "user asked what this means")
- `collection`: optional collection/pack name; created if missing
- `tags`: optional list
Returns the saved entry ID and whether it was a duplicate (dedupe on normalized text + source domain; return existing instead of double-saving).

### `search_phrases`
Full-text search over saved phrases, notes, and context.
- `query` (required), `collection`, `limit` (default 20)
Returns entries with text, context, source, saved date.

### `list_collections`
All collections/packs with counts and last-updated.

### `get_collection`
Full contents of one collection — the "pack" an agent can ingest as grounding (voice, vocabulary, quiz material).

### `recent_phrases`
Most recent saves, `limit` param. Useful for "what have I been collecting lately?"

### `explain_phrase` (optional, v2)
Return the on-device Gemini Nano explanation if the extension generated one; otherwise return saved context only. Never call a cloud model from the server — explanation quality is the calling agent's job.

## Resources

- `phraselet://collections` — index of collections
- `phraselet://collections/{name}` — one pack as clean JSON/markdown an agent can load as context
- `phraselet://recent` — recent saves

## Data model

```json
{
  "id": "phr_01J...",
  "text": "serendipity",
  "context": "…a happy accident, pure serendipity…",
  "source_url": "https://example.com/article",
  "source_title": "Article title",
  "note": "User asked for the meaning",
  "collection": "Words I like",
  "tags": ["vocabulary"],
  "saved_at": "2026-12-23T16:40:00-06:00",
  "saved_by": "agent | extension",
  "explanation": "optional, on-device generated"
}
```

## Guardrails

- **Writes are explicit.** The skill (companion doc) teaches agents to save when asked or when clearly invited — not to silently hoard everything the user reads.
- **Local only by default.** Server binds localhost/stdio; no telemetry; the token pairing prevents other local processes from writing.
- **User can revoke.** Disconnect in extension settings kills the token.
- **No deletion tool in v1.** Agents can add and read; removing is the human's job in the popup. (Add `delete_phrase` later behind a confirmation pattern if demand shows up.)

## Distribution checklist

1. Publish `phraselet-mcp` to npm with a one-line install in the README.
2. List in MCP registries/directories (official registry, Smithery, PulseMCP, etc.).
3. Add "For agents" section to the Chrome Web Store listing and poppyseedlabs.com — differentiator no competitor has.
4. Ship the companion agent skill so agents know *when* to save, not just how.
5. Phrase packs export the same JSON the MCP resources serve — one format for humans sharing and agents ingesting.

## Open questions

- Native messaging host vs. localhost daemon: native messaging is cleaner UX, daemon is simpler cross-browser. (Firefox/Safari later?)
- Should `save_phrase` accept a whole pack import (bulk) for Kindle/Readwise migration?
- Versioning: MCP tool schemas are a public API once agents depend on them — keep v1 minimal and stable.
