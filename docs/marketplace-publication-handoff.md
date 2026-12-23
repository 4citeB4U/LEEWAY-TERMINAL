# Public marketplace publication handoff

**Updated:** 2026-12-23  
**Product:** LeeWay Universal Terminal  
**Publisher:** LeeWay Industries  
**Marketplace package and public-site source:** [4citeB4U/LeeWay-Universal-Terminal](https://github.com/4citeB4U/LeeWay-Universal-Terminal), branch `main`  
**MCP server authorization candidate:** [4citeB4U/LEEWAY-TERMINAL PR #3](https://github.com/4citeB4U/LEEWAY-TERMINAL/pull/3), branch `feat/d061-resource-bound-authorization`, recorded candidate commit `2d06432288af237f18d87411d8b5528e21f3ed15` (deployment provenance still requires direct readback).

This page is the current contributor handoff for the public marketplace track. Keep work in this repository and continue from the recorded state below. Do not restart discovery or create a second plugin to work around an incomplete draft.

## Canonical locations

| Item | Location |
| --- | --- |
| Marketplace plugin package | [`plugins/leeway-universal-terminal/`](../plugins/leeway-universal-terminal/) |
| Public product site | [LeeWay Universal Terminal](https://4citeb4u.github.io/LeeWay-Universal-Terminal/) |
| Public support page | [support.html](https://4citeb4u.github.io/LeeWay-Universal-Terminal/support.html) |
| Public privacy policy | [privacy.html](https://4citeb4u.github.io/LeeWay-Universal-Terminal/privacy.html) |
| Public terms | [terms.html](https://4citeb4u.github.io/LeeWay-Universal-Terminal/terms.html) |
| Public package ZIP | [leeway-universal-terminal.zip](https://4citeb4u.github.io/LeeWay-Universal-Terminal/downloads/leeway-universal-terminal.zip) |

The repositories have different responsibilities: `LeeWay-Universal-Terminal` is the source for the public site and marketplace package; `LEEWAY-TERMINAL` is the recorded MCP server authorization candidate. Do not move the marketplace package to the older repo or assume its PR #3 commit is deployed. Read Railway's actual deployment source and commit before asserting the live server provenance. Preserve the existing staging service and Zitadel settings.

## Product and service boundary

- The Universal Terminal is a standalone Streamable HTTP MCP. It is independent of Device Bridge and of the separate terminal embedded in Device Bridge.
- Its configured service URL is `https://terminal-mcp-staging.up.railway.app/mcp`, with Zitadel issuer `https://leeway-mcp-d3xoxh.us1.zitadel.cloud`.
- That URL is a **staging** endpoint. Do not call it production or claim stable production availability. The public marketplace track still needs a qualified production MCP endpoint before final public submission.
- The supplied continuation record says the staging verifier uses the client-project audience `397622361785898800`, the dedicated Terminal resource project `404980627817914549`, and resource role `terminal.execute`. The project audience must not replace the resource audience or role check.
- Existing ChatGPT OAuth client ID recorded by the Creator is `397629401371514672`. Its actual redirect URIs and supported scopes must be read from Zitadel before any change. Do not infer it has resource-project access, overwrite callbacks, or create another client.
- The existing Native PKCE qualification app and Device Authorization app are separate. Preserve both; the local loopback callback is not a ChatGPT callback. Do not copy the Creator's principal ID into a universal user restriction.
- The documented native command allowlist is `node.version` and `node.help`; this is not an arbitrary shell.
- The seven MCP tool names are `terminal_capabilities`, `terminal_session_create`, `terminal_command_submit`, `terminal_session_status`, `terminal_output_read`, `terminal_session_terminate`, and `terminal_evidence_get`.
- An earlier D061 hosted-execution record reported successful initialize, discovery and a real `node.version` session lifecycle (run `3c2c9294-49c8-4f4b-8fc4-66b46beec346`). That historical result does not establish the current production endpoint or marketplace publication.

Preserve the existing Railway staging service, GitHub Pages site and Zitadel configuration. Do not create API keys, subscriptions, paid services or replacement infrastructure under the current $0 additional spending authorization.

## Public URLs and package metadata

The current `plugin.json` in this repository declares these fields:

- `websiteURL`: https://4citeb4u.github.io/LeeWay-Universal-Terminal/
- `supportURL`: https://4citeb4u.github.io/LeeWay-Universal-Terminal/support.html
- `privacyPolicyURL`: https://4citeb4u.github.io/LeeWay-Universal-Terminal/privacy.html
- `termsOfServiceURL`: https://4citeb4u.github.io/LeeWay-Universal-Terminal/terms.html

These pages were checked after GitHub Pages deployment. Support directs users to the public issue tracker and warns against posting credentials or personal data. The privacy page describes the observed source and hosting behavior, including staging status and provider-controlled log retention. The terms page describes the supported commands and current availability boundary.

**Do not confuse repository metadata with the existing Platform draft.** At the latest portal check on 2026-12-23, the LeeWay Industries organization displayed as verified and an existing LeeWay Universal Terminal draft (version 1.0.1) was open. The portal still displayed Support, Privacy policy and Terms as missing and reported incomplete review information. The source manifest on `main` is now version 1.0.2 and contains all three URLs. Commit `76f27dfa7b4276c59b1551f76b473011e4fc0a20` triggered the Pages package build and cross-platform tests; both completed successfully. The existing portal draft is still version 1.0.1 and still displays the three fields as missing, because the package has not been uploaded to that draft. Do not claim the portal fields are filled until the portal visibly shows their values.

## Continue from the actual checkpoint

1. For site, documentation and marketplace package edits, start from `4citeB4U/LeeWay-Universal-Terminal` `main`. For MCP server code, inspect the recorded `LEEWAY-TERMINAL` PR #3 and its checks. Keep those roles distinct; do not push plugin/site files to the server repo or infer the candidate is deployed.
2. Keep changes in this repo, run the repository-declared checks and rely on their actual result. Do not describe a local check as hosted or production execution.
3. Resolve the manifest/draft version mismatch in this repo and build the upload ZIP from the canonical package folder. Preserve the existing OAuth settings and standalone product identity.
4. Upload that package as an update to the existing LeeWay Universal Terminal marketplace draft. Do not create a private-only plugin or a duplicate listing.
5. Rerun the portal checks and confirm that the website, support, privacy and terms URLs are accepted and accessible. Record the exact scan findings and resulting draft version in this repository.
6. Verify Railway's live deployment source, commit, environment and service from readback. The supplied record names the existing staging project `e1374bdf-fc9b-4193-802d-f12dd107d5b1`, environment `1a9b6eaa-7fc0-4bc7-ae07-f5cb7dc9ee42`, service `c9b6e6b2-113b-45c6-b0ec-694376251faa` and deployment `749b6b89-c852-403b-bfd9-58dee79f1f5c`; treat these as prior recorded values until current readback confirms them. Qualify an existing stable production MCP service before representing the product as production-ready. Preserve staging and do not make production/provider changes without an authorized, cost-free existing target.
7. Complete reviewer information only with a dedicated ready-to-use demo account explicitly approved for reviewer use. Never enter administrator credentials, personal credentials, OAuth tokens or secrets in review materials.
8. A video walkthrough has not been supplied or recorded. The Creator will record or provide the approved walkthrough when the portal requires it.
9. Stop before signing/submitting any legal attestation or accepting a legal agreement. The Creator must review and perform that action. Do not report a submission or approval until the portal confirms it.
10. After OpenAI approval and public listing, verify public discoverability and installation using a separate teammate account. Record observed results; do not infer from the Creator's installed draft.

## Status vocabulary

Use precise states: `SOURCE_UPDATED`, `PACKAGE_BUILT`, `DRAFT_UPLOADED`, `SCAN_PASSED`, `REVIEW_INFO_COMPLETE`, `SUBMITTED`, `APPROVED`, `PUBLISHED`, and `TEAMMATE_INSTALL_VERIFIED`. Each state requires direct evidence from its named system. A repository commit is not a marketplace upload; a draft is not a submission; a submission is not approval; and an account-local install is not public discoverability.
