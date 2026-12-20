# LeeWay Universal Terminal MCP

<!-- LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.REPOSITORY.AUTHORITY
TAG: LEEWAY.TERMINAL.ENTRYPOINT.V1
5WH:
WHAT = Govern the standalone Terminal MCP integration surface.
WHY = Expose scoped execution through existing LeeWay authorities.
WHO = Creator-authorized maintainers and admitted contributors.
WHERE = 4citeB4U/LEEWAY-TERMINAL.
WHEN = 2026-12-20.
HOW = Require verified identity, operation grants and owner-supplied adapters.
AUTHORITY: Identity, Runtime, Device Bridge, Veritas and Receipt Authority remain separately owned.
-->

Terminal is an agent-agnostic MCP interface. It does not own identity, Runtime Fabric, Supervisor, Resource Governor, Formula, Veritas, Receipt Authority, Continuum or Learning Ledger.

## Current adapters

The optional `DeviceBridgeSessionAdapter` maps calls to the current published Device Bridge MCP tools `device_session_start`, `device_session_read`, `device_session_input`, and `device_session_stop`. It uses an already authenticated, owner-scoped MCP client supplied by the host. It creates no direct endpoint or credential, and its process sessions do not establish distributed recovery or sovereign Runtime execution. The existing Device Bridge schemas retain separate stdout and stderr offsets.

Runtime Fabric has no confirmed Terminal interface in the source inspected for this mission. No Runtime endpoint or service-token format is guessed. Missing upstream adapters fail closed.

## Authorization boundary

Zitadel access tokens are verified against configured issuer, audience and JWKS. Tenant identity is accepted only from `urn:zitadel:iam:user:resourceowner:id`; the token must carry `terminal.execute`. A `creator` token claim cannot replace scope. Sensitive operations require a separately injected, operation-bound, unexpired grant decision. The local decision envelope is a candidate adapter interface, not a recovered canonical Creator grant contract, and does not authorize production.

## Development evidence

Run `npm ci`, `npm test` and `npm audit --audit-level=high`. Fixtures prove local interface behavior only. GitHub Actions tests run on Windows, Ubuntu and macOS; they do not prove live authority integration or production readiness.
