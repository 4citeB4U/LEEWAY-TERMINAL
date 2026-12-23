# LeeWay Universal Terminal — ChatGPT plugin package

This folder contains the portable plugin manifest, Streamable HTTP MCP configuration, skill, and artwork for **LeeWay Universal Terminal**. It is distinct from the Terminal integrated into LeeWay Device Bridge.

- MCP transport: `streamable-http`
- Candidate endpoint: `https://terminal-mcp-staging.up.railway.app/mcp` (staging; **not** public-production clearance)
- OAuth: Zitadel, provided client ID `397629401371514672`; no secret bundled.
- Expected tool inventory: seven native Terminal tools, **not verified in the current ChatGPT session**.
- Existing ChatGPT private plugin reference: `plugins_6b2b0e9adfc48191a4aad9a38376a51d` (private creation only; installation, direct authenticated execution, public directory listing are unverified).

## Qualification and release boundary

This is a packaging checkpoint, not evidence of an installed, callable, approved, or published plugin. Its endpoint is staging; marketplace publication requires production endpoint qualification, exact ChatGPT OAuth callback admission, publisher verification, independent Veritas, receipt readback, and platform review. Follow `docs/openai-plugin-publication-readiness.md` and repository `AGENTS.md`. Preserve core server source and Device Bridge unchanged.

## Origin and audit

Reconciled from the Creator-uploaded `leeway-universal-terminal-oauth.zip` with SHA-256 `3711c35066288ead9f5cb1c2d9222a0773bba38fd53e874c2f68da753aa060f2`. Files are stored unpacked for code review; the original ZIP remains a separate conversation artifact. Do not commit tokens, private keys, or local session receipts.
