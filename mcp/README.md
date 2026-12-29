# Phraselet MCP prototype

Ask an assistant to find a phrase you saved and show you the sentence it came from. This local MCP server reads one Phraselet JSON export at startup. It has no connection to Chrome, no network listener and no write tools.

## Try the sample

Use Node.js 22.12 or later. From the repository root, install the prototype's dependencies and run the integration tests.

```sh
npm ci --prefix mcp --ignore-scripts
npm test --prefix mcp
```

In a client that supports local MCP servers over stdio, set the command to the Node executable and pass two absolute paths as arguments. Use the server script first and the JSON file second. For clients that use `mcpServers`, merge this entry into the existing configuration, substituting your paths.

```json
{
  "mcpServers": {
    "phraselet": {
      "command": "node",
      "args": [
        "/absolute/path/to/phrase-collection/mcp/server.mjs",
        "/absolute/path/to/phrase-collection/mcp/example.json"
      ]
    }
  }
}
```

If a desktop client can't find Node, use the path printed by `node -p "process.execPath"` as the command. The client starts and stops the process. Running the command by hand waits for MCP messages on stdin.

Try asking **“Which phrase did I save about a storm? Show me the original sentence and source.”** The [synthetic sample](example.json) should return *in the offing* from *A morning on the water*.

## Use your own cards

1. In Phraselet, choose **Select**, check the cards you want to share, then choose **More → Export… → JSON**. For the entire library, including archived cards, choose **⋯ → Export… → JSON backup** beside **Capture selection**.
2. Keep the file outside the repository. Review it before connecting an assistant. The file itself can contain notes and AI explanations.
3. Replace the second argument with the absolute path to that file and restart the server in your client. Repeat after each fresh export, even if the path stays the same.

**Every card in the chosen file is available to the client.** Filters only narrow results. A client may send results to a remote model. The server excludes notes, AI explanations and unknown fields from both searches and results. Only an individual lookup returns the saved passage and source link. Links keep the HTTP(S) origin and path but lose credentials, query strings and fragments, which can affect where they lead.

Stop the server and remove its client entry to disconnect. This does not erase results already received by a client.

## Tools

| Tool | Inputs | Result |
| --- | --- | --- |
| `search_phrases` | `query`, `tag` or both, optional `status` | Ranked matches across phrase text, passages, titles and tags using Phraselet's typo-tolerant search |
| `get_phrase` | `id` from a result | One card with `contextText` and `sourceUrl` |
| `recent_phrases` | Optional `tag` and `status` | Summaries in descending save-date order |
| `list_tags` | Optional `status` | Alphabetical tags with card counts |

Summaries contain `id`, `selectedText`, `sourceTitle`, `createdAt`, `status` and `tags`. Omit `status` to include both `current` and `archived`. List and search tools accept `limit` (1–50, default 10) and `offset` (default 0). Use `nextOffset` for the next page until it is null.

The server uses Phraselet's import normalization and duplicate handling. It accepts nonempty exports up to 32 MiB and 5,000 cards. Each card needs text and a valid saved date. Use a fresh export if an older file lacks those fields. The [original design draft](../docs/agent/mcp-server-spec.md) and companion skill describe additional tools outside this prototype.
