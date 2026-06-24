# unreal-mcp-setup

One-command setup for **Unreal Engine MCP** (Model Context Protocol) in any UE **5.8+** project.

It enables the required engine plugins in your `.uproject` and writes MCP client
configs so your AI agent (Claude Code, Cursor, VS Code, Gemini, Codex) can drive
the Unreal Editor.

> The MCP server itself ships **inside Unreal Engine 5.8** as the
> `ModelContextProtocol` plugin — this tool doesn't bundle any engine code, it
> just turns the plugins on and drops the client configs. Zero dependencies.

## Install into a project

From your Unreal project folder (the one containing the `.uproject`):

```bash
npx unreal-mcp-setup
```

Other ways:

```bash
# Run straight from GitHub (before it's published to npm)
npx github:artholodkov/mcp-unreal

# Point it at a project explicitly
npx unreal-mcp-setup C:/Work/find-me

# Custom port / only some clients
npx unreal-mcp-setup --port 8123 --clients claude,cursor

# Preview without writing anything
npx unreal-mcp-setup --dry-run
```

## What it does

1. **Enables plugins** in `.uproject` (merges, never duplicates):
   - `ModelContextProtocol` — the MCP server
   - `AIAssistant` — editor AI context
   - `AllToolsets` — aggregator for Scene / Actor / Blueprint / Niagara / UMG / GAS / Physics / Sequencer toolsets
2. **Writes client configs** (merges with existing, keeps your other servers):
   | Client | File |
   |---|---|
   | Claude Code | `.mcp.json` |
   | VS Code | `.vscode/mcp.json` |
   | Cursor | `.cursor/mcp.json` |
   | Gemini | `.gemini/settings.json` |
   | Codex | `.codex/config.toml` |

   All point at `http://127.0.0.1:<port>/mcp` (default port `8000`).

## After running

1. Open the `.uproject` in Unreal Editor — rebuild the plugins if prompted
   (first launch compiles the toolset plugins, so it's slower than usual).
2. **Editor Preferences → General → Model Context Protocol → Auto Start Server.**
   Or run `ModelContextProtocol.StartServer` in the editor console (`` ` ``).
3. Launch your AI agent from the project folder; it discovers the config.

Handy console commands:
- `ModelContextProtocol.StartServer` / `ModelContextProtocol.StopServer`
- `ModelContextProtocol.RefreshTools` — re-pick up toolsets without restart
- `ModelContextProtocol.GenerateClientConfig <ClaudeCode|Cursor|VSCode|Gemini|Codex|All>`

## Options

| Option | Default | Description |
|---|---|---|
| `--port <n>` | `8000` | MCP server port |
| `--url-path <p>` | `/mcp` | MCP server URL path |
| `--clients <list>` | `all` | `all` or comma list: `claude,cursor,vscode,gemini,codex` |
| `--dry-run` | — | Show planned changes without writing |

## License

MIT
