/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.MCP.SERVER
TAG: LEEWAY.TERMINAL.MCP.INTERFACE.V1
5WH: WHAT = Expose bounded Terminal MCP tools. WHY = Let authorized assistants submit and observe permitted execution. WHO = External MCP clients and canonical LeeWay services. WHERE = src/server.mjs. WHEN = 2026-12-20. HOW = MCP Streamable HTTP, Zitadel token verification, tenant-scoped sessions and fail-closed Runtime delegation. LICENSE = MIT (pending owner confirmation).
*/
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { createServer } from 'node:http';
import { bearerFromHeaders, createTokenVerifier } from './auth.mjs';
import { RuntimeClient } from './runtime-client.mjs';

export function createTerminalServer({ verifyToken, runtime, sessions = new Map() }) {
  const server = new McpServer({ name: 'leeway-universal-terminal', version: '0.1.0' });
  const getPrincipal = async (extra) => {
    const principal = await verifyToken(bearerFromHeaders(extra?.requestInfo?.headers));
    if (!principal?.subject || !principal?.tenantId) throw new Error('AUTHENTICATED_PRINCIPAL_REQUIRED');
    return principal;
  };
  const invoke = async (extra, fn) => {
    try { return { content: [{ type: 'text', text: JSON.stringify(await fn(await getPrincipal(extra))) }] }; }
    catch (error) { return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: error.code ?? 'REQUEST_FAILED' }) }] }; }
  };
  const owned = (principal, id) => {
    const session = sessions.get(id);
    if (!session || session.tenantId !== principal.tenantId || session.subject !== principal.subject) throw Object.assign(new Error('SESSION_NOT_FOUND'), { code: 'SESSION_NOT_FOUND' });
    return session;
  };

  server.tool('terminal_capabilities', 'Discover Terminal boundary state and delegated execution capabilities.', {}, (args, extra) => invoke(extra, async (p) => {
    let capabilities = null; let runtimeState = 'UNAVAILABLE';
    try { capabilities = await runtime.discover(p); runtimeState = 'AVAILABLE'; } catch { /* fail closed; discovery remains available */ }
    return { identityState: 'TOKEN_REQUIRED_PER_REQUEST', executionState: runtimeState, capabilities };
  }));
  server.tool('terminal_session_create', 'Create an execution session only when the canonical runtime exposes the approved session operation.', { workId: z.string().min(1).max(128), capability: z.string().min(1).max(128), timeoutMs: z.number().int().min(100).max(900000).default(120000) }, (args, extra) => invoke(extra, async (p) => runtime.create(p, args)));
  server.tool('terminal_command_submit', 'Submit a command through the canonical Runtime Fabric application-command tool; no local shell is exposed.', { command: z.string().min(1).max(32768), requestId: z.string().min(1).max(128) }, (args, extra) => invoke(extra, async (p) => runtime.submit(p, args)));
  server.tool('terminal_output_read', 'Read bounded state/output only when the canonical runtime exposes the operation.', { sessionId: z.string().min(1), cursor: z.number().int().min(0), maxBytes: z.number().int().min(1).max(65536).default(16384), requestId: z.string().min(1).max(128) }, (args, extra) => invoke(extra, async (p) => runtime.read(p, args)));
  server.tool('terminal_session_cancel', 'Request cancellation only through a confirmed canonical lifecycle binding.', { sessionId: z.string().min(1), reason: z.string().min(1).max(512) }, (args, extra) => invoke(extra, async (p) => runtime.cancel(p, args)));
  server.tool('terminal_session_terminate', 'Request termination only through a confirmed canonical lifecycle binding.', { sessionId: z.string().min(1) }, (args, extra) => invoke(extra, async (p) => runtime.terminate(p, args)));
  server.tool('terminal_evidence_get', 'Retrieve evidence only through a confirmed canonical evidence binding.', { sessionId: z.string().min(1) }, (args, extra) => invoke(extra, async (p) => runtime.evidence(p, args)));
  return server;
}

  export function createHttpService({ verifyToken = createTokenVerifier({ issuer: process.env.ZITADEL_ISSUER, audience: process.env.LEEWAY_RUNTIME_MCP_AUDIENCE, jwksUrl: process.env.ZITADEL_JWKS_URL }), runtime = new RuntimeClient({ endpoint: process.env.LEEWAY_RUNTIME_MCP_ENDPOINT, appId: process.env.LEEWAY_TERMINAL_APPLICATION_ID, commandToolName: process.env.LEEWAY_RUNTIME_COMMAND_TOOL }) } = {}) {
  const transports = new Map();
  const http = createServer(async (req, res) => {
    if (req.url !== '/mcp' || !['GET', 'POST', 'DELETE'].includes(req.method)) { res.writeHead(404).end(); return; }
    const id = req.headers['mcp-session-id'];
    let transport = id ? transports.get(id) : null;
    if (!transport && req.method === 'POST') {
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 1_000_000) { res.writeHead(413).end(); return; } }
      let message; try { message = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      if (!isInitializeRequest(message)) { res.writeHead(400).end('MCP initialization required'); return; }
      const sessionId = randomUUID();
      transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => sessionId, onsessioninitialized: (value) => transports.set(value, transport) });
      transport.onclose = () => { const sid = transport.sessionId; if (sid) transports.delete(sid); };
      const mcp = createTerminalServer({ verifyToken, runtime });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, message);
      return;
    }
    if (!transport) { res.writeHead(404).end('Unknown MCP session'); return; }
    await transport.handleRequest(req, res);
  });
  return http;
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}`) {
  const host = process.env.HOST ?? '127.0.0.1'; const port = Number(process.env.PORT ?? 4318);
  createHttpService().listen(port, host, () => process.stderr.write(`LeeWay Terminal MCP listening on ${host}:${port}/mcp\n`));
}
