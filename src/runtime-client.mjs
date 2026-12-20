/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.RUNTIME.ADAPTER
TAG: LEEWAY.TERMINAL.RUNTIME.MCP.CLIENT.V1
5WH: WHAT = Discover the Runtime Fabric MCP catalog without assuming command bindings. WHY = Preserve runtime authorization and fail closed when execution is unbound. WHO = Terminal MCP boundary. WHERE = src/runtime-client.mjs. WHEN = 2026-12-20. HOW = Use explicitly delegated upstream credentials for catalog discovery and deny unbound operations. LICENSE = MIT (pending owner confirmation).
*/
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export class RuntimeUnavailable extends Error {
  constructor(code = 'RUNTIME_BINDING_UNAVAILABLE') { super(code); this.code = code; }
}

// The pinned Runtime Fabric schema defines operations, but its MCP catalog
// does not register a command-envelope tool or a session lifecycle interface.
const operations = new Set(['health', 'capabilities', 'state', 'execute', 'verify']);

export class RuntimeClient {
  constructor({ endpoint, upstreamAudience, credentialProvider, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
    this.endpoint = endpoint;
    this.upstreamAudience = upstreamAudience;
    this.credentialProvider = credentialProvider;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async withClient(principal, operation) {
    if (!this.endpoint || !this.upstreamAudience || typeof this.credentialProvider !== 'function') {
      throw new RuntimeUnavailable('RUNTIME_BINDING_UNAVAILABLE');
    }
    if (!principal?.subject || !principal?.tenantId) throw new RuntimeUnavailable('PRINCIPAL_OR_TENANT_REQUIRED');
    // Only a trusted integration may provide a separately validated upstream
    // credential. Never forward the incoming Terminal bearer token.
    const credential = await this.credentialProvider(principal);
    if (typeof credential?.token !== 'string' || !credential.token || credential.audience !== this.upstreamAudience) {
      throw new RuntimeUnavailable('UPSTREAM_CREDENTIAL_BINDING_UNAVAILABLE');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const transport = new StreamableHTTPClientTransport(new URL(this.endpoint), {
      fetch: (url, init = {}) => {
        const headers = new Headers(init.headers);
        headers.set('authorization', `Bearer ${credential.token}`);
        const signal = init.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal;
        return this.fetch(url, { ...init, headers, signal });
      }
    });
    const client = new Client({ name: 'leeway-universal-terminal', version: '0.1.0' }, { capabilities: {} });
    try {
      await client.connect(transport);
      return await operation(client);
    } catch (error) {
      if (controller.signal.aborted) throw new RuntimeUnavailable('UPSTREAM_TIMEOUT');
      if (error instanceof RuntimeUnavailable) throw error;
      if (/401|403|unauthorized|forbidden/i.test(String(error?.message))) throw new RuntimeUnavailable('UPSTREAM_AUTHORIZATION_DENIED');
      throw new RuntimeUnavailable('UPSTREAM_MCP_FAILURE');
    } finally {
      clearTimeout(timer);
      controller.abort();
      try { await client.close(); } catch { /* transport may already be closed */ }
    }
  }

  async discover(principal) {
    return this.withClient(principal, async (client) => {
      const names = [];
      let cursor;
      const seen = new Set();
      do {
        const page = await client.listTools(cursor ? { cursor } : undefined);
        names.push(...(page.tools ?? []).map((tool) => tool.name));
        cursor = page.nextCursor;
        if (cursor && seen.has(cursor)) throw new RuntimeUnavailable('UPSTREAM_CATALOG_CURSOR_LOOP');
        if (cursor) seen.add(cursor);
      } while (cursor);
      return { service: 'Runtime Fabric MCP', commandTool: null, availableOperations: [], discoveredToolNames: names };
    });
  }

  async command(principal, operation, grantId) {
    if (!operations.has(operation)) throw new RuntimeUnavailable('UNSUPPORTED_RUNTIME_OPERATION');
    if (!principal?.subject || !principal?.tenantId) throw new RuntimeUnavailable('PRINCIPAL_OR_TENANT_REQUIRED');
    if (operation === 'execute' && (typeof grantId !== 'string' || !grantId)) {
      throw new RuntimeUnavailable('CREATOR_GRANT_REQUIRED');
    }
    throw new RuntimeUnavailable('CANONICAL_COMMAND_BINDING_UNAVAILABLE');
  }

  async submit(principal, input) { return this.command(principal, 'execute', input?.grantId); }
  async read() { throw new RuntimeUnavailable('CANONICAL_OUTPUT_BINDING_UNAVAILABLE'); }
  async verify() { throw new RuntimeUnavailable('CANONICAL_EVIDENCE_BINDING_UNAVAILABLE'); }
  async evidence() { throw new RuntimeUnavailable('CANONICAL_EVIDENCE_BINDING_UNAVAILABLE'); }
  async create() { throw new RuntimeUnavailable('CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE'); }
  async cancel() { throw new RuntimeUnavailable('CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE'); }
  async terminate() { throw new RuntimeUnavailable('CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE'); }
}
