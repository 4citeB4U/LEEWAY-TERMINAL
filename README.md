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

The standalone server requires `ZITADEL_ISSUER`, `ZITADEL_AUDIENCE`, `ZITADEL_JWKS_URL`, `ZITADEL_PROJECT_ID`, `TERMINAL_RESOURCE_AUDIENCE`, and `TERMINAL_PUBLIC_URL`. `ZITADEL_AUDIENCE` is the project audience of the OAuth client; `ZITADEL_PROJECT_ID` is the project containing the `terminal.execute` role and must match `TERMINAL_RESOURCE_AUDIENCE`. The resource audience must differ from the client project audience. Missing or duplicate resource binding keeps protected-resource metadata unavailable and rejects MCP requests.

The verifier checks the signed access token, exact issuer, client project audience, resource project audience, expiry, subject and tenant. It then requires `terminal.execute` in the project-specific Zitadel roles claim, with a binding for the token's `urn:zitadel:iam:user:resourceowner:id` tenant. An audience match cannot substitute for that role and tenant binding. OAuth clients request the resource project's audience with `urn:zitadel:iam:org:project:id:<resource-project-id>:aud` and request project-role claims with `urn:zitadel:iam:org:projects:roles`. A `creator` token claim cannot replace the resource role. Sensitive operations require a separately injected, operation-bound, unexpired grant decision. The local decision envelope is a candidate adapter interface, not a recovered canonical Creator grant contract, and does not authorize production.

## Development evidence

Run `npm ci`, `npm test` and `npm audit --audit-level=high`. Fixtures prove local interface behavior only. GitHub Actions tests run on Windows, Ubuntu and macOS; they do not prove live authority integration or production readiness.
