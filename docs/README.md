# LeeWay Universal Terminal — browser workspace

This is the original native HTML/CSS/JavaScript browser UI package, integrated at the repository's `docs/` Pages root without introducing a rendering framework. The product is **LeeWay Universal Terminal**, a standalone MCP distinct from the Terminal integrated into LeeWay Device Bridge.

- Product: [LeeWay Universal Terminal](index.html)
- Developer documentation: [repository README](https://github.com/4citeB4U/LeeWay-Universal-Terminal/blob/main/README.md) and [plugin package](https://github.com/4citeB4U/LeeWay-Universal-Terminal/blob/main/plugins/leeway-universal-terminal/README.md)
- MCP endpoint: `https://terminal-mcp-staging.up.railway.app/mcp` (candidate staging endpoint)
- Transport in the plugin package: Streamable HTTP
- OAuth issuer: `https://leeway-mcp-d3xoxh.us1.zitadel.cloud`

## Preserved interface

The existing UI retains PowerShell, Bash and CMD workspace labels, multiple tabs, per-tab drafts and command history, output display/scrolling, Agent CodeSpace, command staging, handoff export, Run and Cancel controls, and keyboard shortcuts. The profile selector is a **workspace label only**. The inspected standalone server source allowlists only `node.version` and `node.help`; it does not provide PowerShell, Bash or CMD shell execution.

CodeSpace staging does not execute. Handoff export contains selected workspace drafts, result metadata, code and notes; review it for sensitive content before sharing. Adapter credentials are never included in the exported object.

## Connection and safety boundary

Run is disabled unless an attached host adapter reports, on a fresh status check:

1. Authenticated identity.
2. Successful MCP initialization.
3. An authorized server session mapped to the selected UI tab.
4. A command in the verified `node.version` / `node.help` allowlist.

The adapter must map UI tab IDs to server-issued MCP session IDs internally; it must not send a UI tab ID as a server session ID. Cancellation remains disabled unless the authenticated server capability explicitly supports it. The standalone seven-tool source does not register a cancellation tool.

The browser adapter is **not configured or qualified**. Public checks found:

- The candidate service's protected-resource metadata responded with HTTP 200 and named the Zitadel issuer.
- The issuer's OIDC discovery document responded with HTTP 200 and advertised PKCE `S256`.
- The candidate service's `/healthz` responded with `identityConfigured: true` and `authenticatedExecutionVerified: false`.
- An OPTIONS preflight for `https://4citeb4u.github.io` to `/mcp` returned HTTP 404, with no `Access-Control-Allow-Origin` response header.

The standalone source now supports exact HTTPS origins through the optional `TERMINAL_BROWSER_ORIGINS` setting. For Pages, configure the exact origin `https://4citeb4u.github.io` (without the repository path). The candidate service must be deployed with that origin before the preflight can pass; this source change does not establish the live service's configuration. CORS is not an authorization control.

The existing ChatGPT client registration, browser callback/origin registration, authenticated tool schemas and a browser-safe token lifecycle have not been read back. Consequently this GitHub Pages site sends no MCP request, opens no OAuth flow, stores no token and claims no live session or command execution. A browser adapter requires the service and identity owners to authorize and configure the Pages origin and client flow first; do not bypass CORS or proxy commands through Pages.

## Local checks

From the repository root, run:

```sh
npm ci
npm test
```

The test command runs the original UI checks together with the Terminal source, connection-state and static-site tests. The UI is served from `docs/` by GitHub Pages only after the authorized `main` branch workflow deploys it.
