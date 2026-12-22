# LeeWay Universal Terminal — OpenAI Plugin Publication Readiness

<!-- LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.PUBLICATION.READINESS
TAG: LEEWAY.D061.OPENAI.PLUGIN.READINESS.V1
5WH:
WHAT = Record verified OpenAI public plugin requirements and D061 readiness.
WHY = Prepare one reusable Terminal package without claiming unverified publication gates.
WHO = LeeWay Industries, Creator-authorized maintainers, OpenAI review.
WHERE = LEEWAY-TERMINAL/docs/openai-plugin-publication-readiness.md.
WHEN = 2026-12-22.
HOW = Read current official OpenAI plugin docs and record evidence-backed status.
LICENSE = MIT pending source-owner confirmation.
-->

## Scope and review date

Reviewed the current OpenAI plugin documentation on 2026-12-22. The public plugin directory is shared by ChatGPT and Codex. A plugin can package a portable `plugin.json`, an `mcp.json`, a skill, and assets. Public submission uses a ZIP uploaded through the OpenAI Developer Dashboard, followed by automated checks, MCP scan, review, approval, and a separate publication action.

Official references:

- [Plugin architecture](https://developers.openai.com/plugins/concepts/plugins)
- [Package your plugin](https://developers.openai.com/plugins/build/plugins)
- [Upload and submit your plugin](https://developers.openai.com/plugins/deploy/submission)
- [Remote MCP server review requirements](https://developers.openai.com/plugins/deploy/app-review)
- [Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)

## Requirements verified from the platform documentation

- A public remote MCP submission must use a stable, publicly accessible HTTPS endpoint; a local or testing endpoint is not eligible.
- The plugin package must include the remote MCP URL and authentication configuration. For OAuth, it must declare HTTPS authorization and token URLs plus a client mode. A preregistered client uses `client.mode: "provided"` and a registered client ID; its exact dashboard callback must be added to the provider. Client secrets and private keys must stay out of the ZIP.
- The platform supports DCR only when the provider supplies a registration URL. CIMD requires advertised provider support. A public plugin can instead use a registered OAuth client.
- Public package metadata includes the publisher identity, name, description, logo, website, privacy policy, terms, support contact, and example prompts. Public URLs must be reachable and identify the same publisher.
- Publisher identity or business affiliation must be verified in the OpenAI Platform Dashboard before publication under that name.
- The dashboard scans the hosted MCP tools and their schemas and annotations. Review fields include plugin metadata, company and policy URLs, tool information, test prompts and responses, and localization.
- Authenticated MCP submissions need reviewer access that works without extra configuration. The guidelines require a fully featured demo account with sample data; reviewer access must not expose customer data or administrative privileges.
- Public listing and installation do not grant Terminal execution rights. Terminal OAuth, the resource audience, tenant binding, and `terminal.execute` remain mandatory.

## D061 evidence-backed state

| Gate | State | Evidence or boundary |
| --- | --- | --- |
| Standalone Terminal MCP | Existing candidate | The preserved candidate contract at `2d06432288af237f18d87411d8b5528e21f3ed15` records nine delegated tools. The standalone native development server currently exposes two native commands (`node.version`, `node.help`); do not conflate the candidate interface with a live Runtime binding. |
| Candidate OAuth | Qualified historically | Resource-bound access, PKCE, and native execution evidence remain in the D061 engineering timeline and checkpoints. |
| Current ChatGPT connection | Not created | Earlier custom-app draft required a user-defined OAuth client ID and was closed without creating an app. |
| ChatGPT OAuth callback | Not registered | The loopback callback used by PKCE qualification is not a ChatGPT callback and must not be reused. The current platform callback must be read from the actual plugin dashboard flow. |
| OAuth client configuration | Not read back for this integration | Existing ChatGPT and Terminal client identifiers are preserved in the private D061 authority evidence. No registration was changed for this publication attempt. |
| Production MCP endpoint | Not established | The observed Railway endpoint is staging and is not eligible for public submission. |
| Publisher verification | Not established | “LeeWay Industries” is the requested publisher name; OpenAI business verification has not been observed. |
| Product website, privacy, terms, and support URLs | Not established | No URL is inserted until its publisher ownership and public availability are verified. |
| Reviewer account | Not established | Requires an individually authorized, isolated identity and real restricted execution. |
| Invitations and access requests | Blocked at authority discovery | A targeted search of the local authorized Agent Skills and Terminal sources found no canonical invitation store, access-request API, or role-revocation contract. Implementing a Terminal-owned store would duplicate identity/access authority and cannot establish production grants. |
| Veritas and Receipt Authority | Not qualified | Independent review and canonical receipt admission remain open. |
| Public submission and catalog listing | Not submitted | No submission ID, approval, publication, or permanent listing URL exists in the evidence reviewed. |

## Next actions

1. **Protected operation admission:** Canonical `leeway-bootstrap-authority` and `leeway-tool-gateway` discovery were invoked on 2026-12-22. Both returned their governing documentation only. No task-scoped grant ID, capability ID, runtime identity, scope, or expiry was exposed. Existing session receipt remains `PARTIAL_UNTIL_TASK_SPECIFIC_RUNTIME_GATES_VERIFIED`; the DPAPI credential remains untouched. The next eligible operation is to obtain the existing canonical session admission through an operational Tool Gateway adapter, then use its exact authorized READ capability to inspect the existing Zitadel app. Do not mint a substitute grant or credential.
2. Read back the existing ChatGPT application, preserving its current callbacks and client settings.
3. Read the actual ChatGPT plugin callback from the supported dashboard flow and register it through the authorized provider operation.
4. Complete an actual authenticated ChatGPT connection and discover the tools exposed by the qualified production endpoint. Candidate contract has nine delegated tools; standalone native development currently exposes two commands. The intended live tool count must be established by actual platform discovery.
5. Recover canonical access-request, invitation, role-assignment, persistence, and revocation interfaces before implementing those operations.
6. Establish publisher identity and the real public company, support, privacy, and terms URLs.
7. Create and qualify isolated reviewer access, then upload and submit the production package through the official portal.

This record documents requirements and current state. It does not constitute OAuth registration, production qualification, independent verification, receipt admission, submission, approval, or publication.
