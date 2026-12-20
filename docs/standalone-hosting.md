# Standalone Terminal MCP hosting

<!-- LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.HOSTING
TAG: LEEWAY.TERMINAL.HOSTING.V1
5WH:
WHAT = Describe standalone Terminal hosting and identity configuration.
WHY = Keep Terminal access separate from Device Bridge.
WHO = Authorized Terminal operators.
WHERE = docs/standalone-hosting.md
WHEN = 2026-12-19
HOW = Configure the existing Node service and its own OAuth resource.
-->

The server runs with `npm ci` and `npm start`. Set `HOST=0.0.0.0` and the hosting platform's `PORT` for an online service. Terminate TLS at the approved host. No container or device is required.

## Identity

Configure these values from the authorized deployment and Zitadel application registration.

| Variable | Meaning |
| --- | --- |
| `LEEWAY_TERMINAL_RESOURCE_URL` | Exact public HTTPS URL ending in `/mcp` |
| `ZITADEL_ISSUER` | Trusted HTTPS issuer, matching the token issuer |
| `ZITADEL_JWKS_URL` | Trusted issuer HTTPS key set URL |
| `LEEWAY_TERMINAL_AUDIENCE` | Audience issued for the Terminal resource |
| `LEEWAY_TERMINAL_ALLOWED_ORIGINS` | Optional comma-separated additional trusted browser origins |
| `LEEWAY_TERMINAL_OAUTH_SCOPES` | Optional comma-separated scopes advertised to clients, confirmed with the identity owner |

The issuer must be configured to issue tokens with the Terminal audience for the registered client. The server accepts only the `urn:zitadel:iam:user:resourceowner:id` organization claim for tenant identity. Zitadel documents `urn:zitadel:iam:user:resourceowner` as the scope requesting that claim and `urn:zitadel:iam:org:project:id:{projectid}:aud` for a project audience. Confirm the actual project ID and client flow before configuring the advertised scopes. See [Zitadel scopes](https://zitadel.com/docs/apis/openidoauth/scopes). Verify the actual issuer metadata and client registration with the identity owner. The service publishes protected-resource metadata at `/.well-known/oauth-protected-resource/mcp`. An unauthenticated MCP request receives a Bearer challenge pointing to that metadata when configuration is available. Missing bindings fail closed.

Register the public `/mcp` URL as its own MCP connection in the authorized ChatGPT workspace. The client registration and redirect URIs must match the identity provider's supported OAuth flow. Do not reuse a Device Bridge audience or put credentials in source.

## Execution

The host must supply an authenticated Creator grant adapter for each operation. The local adapter seam checks the principal, tenant, operation, request digest and expiration. This seam is not the canonical grant authority. Without it, operations are denied.

The current source has no registered canonical Runtime command tool, durable session/output contract, or trusted upstream credential provider. The Terminal denies those operations. Setting a Runtime URL alone does not enable execution. The Runtime owner must publish and qualify the required interfaces and audience/scope rules before an adapter can be enabled.

## Qualification

Run `npm test` locally. On an authorized staging endpoint, verify the metadata, OAuth login, MCP initialization and tool discovery, wrong-audience and cross-tenant denials. Then qualify the canonical Runtime operation and obtain independent verification and receipt evidence before production release.
