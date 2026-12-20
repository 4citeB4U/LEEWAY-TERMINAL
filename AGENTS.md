# LeeWay Universal Terminal — repository entrypoint

<!-- LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.REPOSITORY.AUTHORITY
TAG: LEEWAY.TERMINAL.ENTRYPOINT.V1
5WH:
WHAT = Govern the standalone Terminal MCP integration surface.
WHY = Expose permitted execution through existing LeeWay authorities without replacing them.
WHO = Creator-authorized maintainers and admitted outside contributors.
WHERE = Repository root of LEEWAY-TERMINAL.
WHEN = 2026-12-20.
HOW = Fail-closed identity and execution adapters, bounded sessions, auditable contracts, tests.
LICENSE = MIT (pending source-owner confirmation).
-->

Terminal is an agent-agnostic, LLM-agnostic execution interface. It does not own agents, workforce scheduling, identity authority, Supervisor, Runtime Fabric, Formula, Veritas or Receipt Authority. Use canonical upstream interfaces. Keep local and synthetic adapters clearly distinguished from live services. Never infer authorization from connectivity or node availability. Run `npm test` before proposing source changes. Production execution is prohibited unless canonical identity, permission and execution bindings are configured and independently qualified.

Current repair boundary: the only accepted tenant claim is Zitadel `urn:zitadel:iam:user:resourceowner:id`; the token must also carry `terminal.execute`. A Creator claim never substitutes for scope. Mutations and sensitive reads require an injected operation grant. The current local grant envelope is not yet a recovered canonical Creator grant contract. Runtime remains unbound. The optional Device Bridge adapter maps only to the current published `device.session.*` MCP tools and requires the host's already-authenticated, owner-scoped MCP client; it does not establish a sovereign Runtime route, distributed recovery, receipt custody, or production authority. Do not add endpoint paths or service credential conventions until the owning service publishes them.
