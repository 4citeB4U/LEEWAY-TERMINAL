/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.RUNTIME.ADAPTER
TAG: LEEWAY.TERMINAL.RUNTIME.MCP.CLIENT.V1
5WH: WHAT = Call existing Runtime Fabric MCP using its discovered command tool. WHY = Avoid invented REST paths and preserve runtime authorization. WHO = Terminal MCP boundary. WHERE = src/runtime-client.mjs. WHEN = 2026-12-20. HOW = Initialize MCP, discover tools, submit canonical application-command envelope, validate results, and fail closed. LICENSE = MIT (pending owner confirmation).
*/
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export class RuntimeUnavailable extends Error { constructor(code = 'RUNTIME_BINDING_UNAVAILABLE') { super(code); this.code = code; } }
const toolNames = Object.freeze({ health: 'health', capabilities: 'capabilities', state: 'state', execute: 'execute', verify: 'verify' });
const tiers = Object.freeze({ health: 'READ', capabilities: 'READ', state: 'READ', execute: 'OPERATE', verify: 'READ' });
const requiredScope = Object.freeze({ execute: 'device.bridge.execute' });

export class RuntimeClient {
  constructor({ endpoint, appId, fetchImpl = fetch, timeoutMs = 5000, commandToolName, requiredExecuteScope = 'device.bridge.execute' } = {}) {
    this.endpoint = endpoint; this.appId = appId; this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs; this.commandToolName = commandToolName; this.requiredExecuteScope = requiredExecuteScope;
  }
  async withClient(token, operation) {
    if (!this.endpoint || !this.appId || !this.commandToolName) throw new RuntimeUnavailable('RUNTIME_BINDING_UNAVAILABLE');
    if (typeof token !== 'string' || !token) throw new RuntimeUnavailable('UPSTREAM_ACCESS_TOKEN_REQUIRED');
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers = new Headers({ authorization: `Bearer ${token}` });
    const transport = new StreamableHTTPClientTransport(new URL(this.endpoint), { fetch: (url, init = {}) => {
      const merged = new Headers(init.headers); merged.set('authorization', headers.get('authorization'));
      return this.fetch(url, { ...init, headers: merged, signal: controller.signal });
    } });
    const client = new Client({ name: 'leeway-universal-terminal', version: '0.1.0' }, { capabilities: {} });
    try { await client.connect(transport); return await operation(client); }
    catch (error) {
      if (controller.signal.aborted) throw new RuntimeUnavailable('UPSTREAM_TIMEOUT');
      if (/401|403|unauthorized|forbidden/i.test(String(error?.message))) throw new RuntimeUnavailable('UPSTREAM_AUTHORIZATION_DENIED');
      if (error instanceof RuntimeUnavailable) throw error;
      throw new RuntimeUnavailable('UPSTREAM_MCP_FAILURE');
    } finally { clearTimeout(timer); try { await client.close(); } catch { /* transport may already be closed */ } }
  }
  async discover(principal) {
    return this.withClient(principal.upstreamToken, async (client) => {
      const { tools = [] } = await client.listTools();
      return { service: 'Runtime Fabric MCP', commandTool: tools.some((tool) => tool.name === this.commandToolName) ? this.commandToolName : null,
        availableOperations: Object.keys(toolNames).filter((operation) => tools.some((tool) => tool.name === toolNames[operation])),
        discoveredToolNames: tools.map((tool) => tool.name) };
    });
  }
  async command(principal, operation, args = {}, correlationId) {
    if (operation === 'execute' && !principal.scopes?.includes(this.requiredExecuteScope)) throw new RuntimeUnavailable('EXECUTION_SCOPE_REQUIRED');
    const request = this.envelope(principal, operation, args, correlationId);
    return this.withClient(principal.upstreamToken, async (client) => {
      const { tools = [] } = await client.listTools();
      const commandTool = tools.find((tool) => tool.name === this.commandToolName);
      if (!commandTool) throw new RuntimeUnavailable('CANONICAL_COMMAND_TOOL_UNAVAILABLE');
      const result = await client.callTool({ name: this.commandToolName, arguments: request });
      if (result.isError) throw new RuntimeUnavailable('UPSTREAM_COMMAND_REJECTED');
      const text = result.content?.filter((part) => part.type === 'text').map((part) => part.text).join('\n') ?? '';
      let payload; try { payload = JSON.parse(text); } catch { throw new RuntimeUnavailable('INVALID_UPSTREAM_RESPONSE'); }
      if (payload?.traceId && payload.traceId !== correlationId) throw new RuntimeUnavailable('CORRELATION_MISMATCH');
      return payload;
    });
  }
  envelope(principal, operation, args = {}, correlationId) {
    if (!Object.hasOwn(toolNames, operation)) throw new RuntimeUnavailable('UNSUPPORTED_RUNTIME_OPERATION');
    if (!principal?.subject || !principal?.tenantId || !correlationId) throw new RuntimeUnavailable('PRINCIPAL_TENANT_OR_CORRELATION_REQUIRED');
    return { applicationId: this.appId, operation, authorityTier: tiers[operation], traceId: correlationId,
      args: { ...args, actorPrincipal: principal.subject, tenantId: principal.tenantId }, skillWeave: [] };
  }
  async submit(principal, input) { return this.command(principal, 'execute', { command: input.command, requestId: input.requestId }, input.requestId); }
  async read(principal, input) { return this.command(principal, 'state', { sessionId: input.sessionId, cursor: input.cursor, maxBytes: input.maxBytes }, input.requestId ?? crypto.randomUUID()); }
  async verify(principal, input) { return this.command(principal, 'verify', input, input.requestId ?? crypto.randomUUID()); }
  async create() { throw new RuntimeUnavailable('CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE'); }
  async cancel() { throw new RuntimeUnavailable('CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE'); }
  async terminate() { throw new RuntimeUnavailable('CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE'); }
  async evidence() { throw new RuntimeUnavailable('CANONICAL_EVIDENCE_BINDING_UNAVAILABLE'); }
}
