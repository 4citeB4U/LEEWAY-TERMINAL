# D061 Tool Annotation Repair and Verification

This procedure documents the repair completed for the Universal Terminal MCP tools.

## Scope and source of truth

- Repository: `4citeB4U/LeeWay-Universal-Terminal`
- Source file: `src/standalone-mcp.mjs`
- MCP SDK observed in the qualified checkout: `@modelcontextprotocol/sdk 1.32.3`
- Register tools with `McpServer.registerTool(name, config, callback)`; provide safety values in `config.annotations`.
- Do not use the legacy `mcp.tool(...)` helper for tools that need explicit annotations.

## Annotation policy

Every registered tool must provide boolean values for all three keys:

- `readOnlyHint`
- `destructiveHint`
- `openWorldHint`

Current standalone mappings:

| Tool | readOnlyHint | destructiveHint | openWorldHint |
| --- | --- | --- | --- |
| `terminal_capabilities` | true | false | false |
| `terminal_session_create` | false | false | false |
| `terminal_command_submit` | false | false | false |
| `terminal_session_status` | true | false | false |
| `terminal_output_read` | true | false | false |
| `terminal_session_terminate` | false | true | false |
| `terminal_evidence_get` | true | false | false |

The standalone command provider is restricted to `node.version` and `node.help`. If command capability or tool behavior changes, review these values against the actual implementation before editing them. Do not set annotations merely to satisfy a scanner.

## Repeatable contributor process

1. Start from the current GitHub `main`; record the exact base commit.
2. Create a focused repair branch. Do not work from an unrelated temp checkout or stale branch.
3. Inspect `package.json`, the installed SDK version, and the actual `tool` helper before editing.
4. Update the registration helper to call `registerTool` with an explicit `annotations` object. Fail closed if a tool has no mapping.
5. Review the diff and confirm only intended source/docs changed.
6. Run from the repository root:
   - `npm ci`
   - `node --check src/standalone-mcp.mjs`
   - `npm run test`
   - `npm run test:real`
7. Push the branch, open a PR, and confirm remote CI. Do not copy a local pass into the remote CI status.
8. Merge only with Creator authorization and required checks. Confirm the merge commit and read the changed source back from `main`.
9. Deploy only through the separately authorized staging/production procedure. Then rerun the OpenAI MCP scan and confirm all seven tool definitions and annotations remotely.
10. Record observed results, exact commit IDs, test output, failures, and unrun paths. Never claim the marketplace scan, deployment, reviewer acceptance, or publication succeeded until observed.

## PowerShell execution notes

- Run a complete saved script with `pwsh -NoProfile -File .\script.ps1`; do not paste it as independent prompt lines when it contains a multi-line control block.
- Before running npm commands, set the working directory to the cloned repository root. Otherwise npm may look for `package.json` under the user profile.
- Do not place pipeline stages inside a function and expect their local variables to remain visible outside it.
- Avoid an exact whole-helper text replacement unless the script verifies the helper boundaries and expected match count before writing.
- Write a backup before a source mutation. Print stage status and preserve the original error.
- Local tests do not prove remote GitHub, Railway, OAuth, marketplace, production, Veritas, or Receipt Authority states.
