# LeeWay Universal Terminal — Standalone MCP & Browser Interface

<!-- LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.REPOSITORY.AUTHORITY
TAG: LEEWAY.TERMINAL.ENTRYPOINT.V1
5WH:
WHAT = Govern the standalone Terminal MCP integration surface.
WHY = Expose scoped execution through existing LeeWay authorities.
WHO = Creator-authorized maintainers and admitted contributors.
WHERE = 4citeB4U/LeeWay-Universal-Terminal.
WHEN = 2026-12-20.
HOW = Require verified identity, operation grants and owner-supplied adapters.
AUTHORITY: Identity, Runtime, Device Bridge, Veritas and Receipt Authority remain separately owned.
-->

**LeeWay Universal Terminal** is a standalone, agent-agnostic, LLM-agnostic and OS-agnostic MCP product from **LeeWay Industries**, developed by **Leonard J Lee**. The browser workspace is the human-facing interface; the native MCP plugin is the agent-facing interface. Both target the same standalone Terminal service. This product is separate from the LeeWay Terminal integrated into Device Bridge.

<p align="center">
  <img src="docs/assets/branding/lewway-teminal-logo.png" width="430" alt="Official LeeWay Universal Terminal logo">
</p>
<p align="center">
  <img src="docs/assets/branding/leewaytermbutton.png" width="120" alt="Official LeeWay Terminal button mark">
  &nbsp;&nbsp;
  <img src="docs/assets/branding/terminal%20banner.png" width="390" alt="Official LeeWay Universal Terminal banner">
</p>

- **Existing browser UI:** [`docs/index.html`](docs/index.html), served as static files.
- **Developer docs:** [`docs/README.md`](docs/README.md).
- **Marketplace contributor handoff:** [`docs/marketplace-publication-handoff.md`](docs/marketplace-publication-handoff.md).
- **Native plugin:** [`plugins/leeway-universal-terminal/`](plugins/leeway-universal-terminal/).
- **Repository:** [4citeB4U/LeeWay-Universal-Terminal](https://github.com/4citeB4U/LeeWay-Universal-Terminal).
- **Expected Pages URL:** [https://4citeb4u.github.io/LeeWay-Universal-Terminal/](https://4citeb4u.github.io/LeeWay-Universal-Terminal/). The site is not live until the `main` deployment and public response are verified.

## Browser workspace and connection truth

The existing browser UI is preserved in `docs/`, including PowerShell/Bash/CMD workspace labels, multiple tabs, per-tab history, output and scrolling, Agent CodeSpace, command staging, handoff export, keyboard shortcuts, Run and Cancel controls. The profile selector is **display context only**: the standalone native provider source allowlists `node.version` and `node.help`, not those operating-system shells.

The UI starts **Disconnected**. Run remains disabled until a trusted host adapter freshly confirms authenticated identity, MCP initialization and an authorized server session mapped to the selected UI tab. Cancellation is available only if an authenticated server capability explicitly supports it. The standalone seven-tool source does not expose a cancellation tool.

GitHub Pages is static hosting; it does not run the Terminal server or proxy privileged commands. The browser adapter is not configured or qualified:

- The candidate endpoint's protected-resource metadata returned HTTP 200 and named the configured Zitadel issuer.
- Zitadel's OIDC discovery endpoint returned HTTP 200 and advertised PKCE `S256`.
- The candidate service `/healthz` returned `identityConfigured: true` and `authenticatedExecutionVerified: false`.
- An OPTIONS request for the expected GitHub Pages origin to `/mcp` returned HTTP 404, with no `Access-Control-Allow-Origin` header.
- The ChatGPT OAuth client's browser suitability, exact callback/origin registration, authenticated tool schemas and browser token lifecycle have not been verified.

The standalone source now supports an exact HTTPS origin allowlist through the optional `TERMINAL_BROWSER_ORIGINS` comma-separated setting. For the Pages site, the configured origin is `https://4citeb4u.github.io` (the repository subpath is not part of an origin). The deployed service must be updated and configured with that origin before the preflight can pass; this repository does not change the live host configuration. CORS does not provide authentication or authorize execution.

Therefore the website sends no MCP request, opens no OAuth flow, stores no access token and claims no live session or command execution. Do not bypass CORS, embed secrets, weaken authorization or proxy commands through Pages. The actual public browser connection requires the service and identity owners to qualify an approved client and origin.

## Installation, OAuth and development

The native package declares a provided Zitadel OAuth client and Streamable HTTP in [`plugins/leeway-universal-terminal/mcp.json`](plugins/leeway-universal-terminal/mcp.json). It targets the staging candidate `https://terminal-mcp-staging.up.railway.app/mcp`, with issuer `https://leeway-mcp-d3xoxh.us1.zitadel.cloud`. The existing eight scopes remain in that package; they are not browser-client approval or proof of access.

Use the native plugin through an MCP host that supports the package's transport and OAuth configuration. Read the [plugin package guide](plugins/leeway-universal-terminal/README.md) and [publication readiness record](docs/openai-plugin-publication-readiness.md). Verify callback, client type, audience, tenant role, user admission and server tool discovery with the respective owners before connecting.

For source development:

```sh
npm ci
npm test
npm start
```

The browser UI requires HTTP(S) for ES modules. `npm test` includes the server regression suite, original browser UI checks, and new adapter-state/static-site checks. `npm start` starts the local standalone MCP; a local process is not a public deployment or a browser-authorized connection.

## Supported platforms and session boundaries

The CI matrix exercises source fixtures on Ubuntu, Windows and macOS with Node.js 22. This does not claim that a live Terminal execution host or a particular MCP client has been qualified on each OS. The browser interface is static HTML/CSS/JavaScript and keeps the original three profile labels without claiming native shell support.

The standalone native provider owns principal-scoped, bounded in-process sessions and a fixed command allowlist. It does not establish durable cross-process recovery, cross-interface session discovery, agent activity subscriptions, or session synchronization. Session state and evidence are only visible through actual authenticated tools supported by the running server; no cross-user or cross-tenant access is implied. Local execution measurements are not canonical authority receipts.

Terminal is an agent-agnostic MCP interface. It does not own agents, workforce scheduling, identity authority, Supervisor, Runtime Fabric, Formula, Veritas or Receipt Authority.

## Current adapters

The optional `DeviceBridgeSessionAdapter` maps calls to the current published Device Bridge MCP tools `device_session_start`, `device_session_read`, `device_session_input`, and `device_session_stop`. It uses an already authenticated, owner-scoped MCP client supplied by the host. It creates no direct endpoint or credential, and its process sessions do not establish distributed recovery or sovereign Runtime execution. The existing Device Bridge schemas retain separate stdout and stderr offsets.

Runtime Fabric has no confirmed Terminal interface in the source inspected for this mission. No Runtime endpoint or service-token format is guessed. Missing upstream adapters fail closed.

## Authorization boundary

The standalone server requires `ZITADEL_ISSUER`, `ZITADEL_AUDIENCE`, `ZITADEL_JWKS_URL`, `ZITADEL_PROJECT_ID`, `TERMINAL_RESOURCE_AUDIENCE`, and `TERMINAL_PUBLIC_URL`. `TERMINAL_BROWSER_ORIGINS` optionally configures exact HTTPS browser origins for CORS; it accepts comma-separated origins only, not paths or wildcards. `ZITADEL_AUDIENCE` is the project audience of the OAuth client; `ZITADEL_PROJECT_ID` is the project containing the `terminal.execute` role and must match `TERMINAL_RESOURCE_AUDIENCE`. The resource audience must differ from the client project audience. Missing or duplicate resource binding keeps protected-resource metadata unavailable and rejects MCP requests.

The verifier checks the signed access token, exact issuer, client project audience, resource project audience, expiry, subject and tenant. It then requires `terminal.execute` in the project-specific Zitadel roles claim, with a binding for the token's `urn:zitadel:iam:user:resourceowner:id` tenant. An audience match cannot substitute for that role and tenant binding. OAuth clients request the resource project's audience with `urn:zitadel:iam:org:project:id:<resource-project-id>:aud` and request project-role claims with `urn:zitadel:iam:org:projects:roles`. A `creator` token claim cannot replace the resource role. Sensitive operations require a separately injected, operation-bound, unexpired grant decision. The local decision envelope is a candidate adapter interface, not a recovered canonical Creator grant contract, and does not authorize production.

## Development evidence

Run `npm ci`, `npm test` and `npm audit --audit-level=high`. Fixtures prove local interface behavior only. GitHub Actions tests run on Windows, Ubuntu and macOS; they do not prove live authority integration or production readiness.
