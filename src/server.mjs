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

export function createTerminalServer({ verifyToken, authorizeOperation, runtime, sessions = new Map(), requests = new Set() }) {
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
  const requireGrant = async (principal, operation, input) => {
    if (typeof authorizeOperation !== 'function') throw Object.assign(new Error('CREATOR_GRANT_AUTHORITY_UNAVAILABLE'), { code: 'CREATOR_GRANT_AUTHORITY_UNAVAILABLE' });
    let decision;
    try { decision = await authorizeOperation({ principal, operation, input }); }
    catch { throw Object.assign(new Error('CREATOR_GRANT_DENIED'), { code: 'CREATOR_GRANT_DENIED' }); }
    const expiresAt = Date.parse(decision?.expiresAt);
    if (decision?.state !== 'AUTHORIZED' || decision.principal !== principal.subject || decision.tenantId !== principal.tenantId || decision.operation !== operation || typeof decision.grantId !== 'string' || !decision.grantId || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      throw Object.assign(new Error('CREATOR_GRANT_DENIED'), { code: 'CREATOR_GRANT_DENIED' });
    }
    return decision;
  };

  server.tool('terminal_capabilities', 'Discover Terminal boundary state and delegated execution capabilities.', {}, (args, extra) => invoke(extra, async (p) => {
    let capabilities = null; let runtimeState = 'UNAVAILABLE';
    try { capabilities = await runtime.discover(p); runtimeState = 'AVAILABLE'; } catch { /* fail closed; discovery remains available */ }
    return { identityState: 'TOKEN_REQUIRED_PER_REQUEST', executionState: runtimeState, capabilities };
  }));
  server.tool('terminal_session_create', 'Create a tenant and principal scoped delegated execution session.', { workId: z.string().min(1).max(128), executable: z.enum(['node', 'npm', 'git', 'powershell']), arguments: z.array(z.string().max(2048)).max(64).default([]), cwd: z.string().min(1).max(1024).default('.'), timeoutMs: z.number().int().min(1000).max(1800000).default(300000) }, (args, extra) => invoke(extra, async (p) => {
    const grant = await requireGrant(p, 'terminal.session.create', args);
    const created = await runtime.create(p, { ...args, grantId: grant.grantId });
    if (!created?.sessionId) throw Object.assign(new Error('RUNTIME_SESSION_ID_MISSING'), { code: 'INVALID_RUNTIME_RESPONSE' });
    sessions.set(created.sessionId, { tenantId: p.tenantId, subject: p.subject, workId: args.workId, createdAt: new Date().toISOString() });
    return created;
  }));
  server.tool('terminal_command_submit', 'Submit a command through the existing authorized runtime; no local shell is exposed.', { sessionId: z.string().min(1), command: z.string().min(1).max(32768), requestId: z.string().uuid() }, (args, extra) => invoke(extra, async (p) => {
    owned(p, args.sessionId);
    const requestKey = `${p.tenantId}:${p.subject}:${args.sessionId}:${args.requestId}`;
    if (requests.has(requestKey)) throw Object.assign(new Error('DUPLICATE_EXECUTION_REQUEST'), { code: 'DUPLICATE_EXECUTION_REQUEST' });
    const grant = await requireGrant(p, 'terminal.execution.submit', args);
    requests.add(requestKey);
    return runtime.submit(p, { ...args, grantId: grant.grantId });
  }));
  server.tool('terminal_session_status', 'Read delegated session lifecycle state without consuming output.', { sessionId: z.string().min(1) }, (args, extra) => invoke(extra, async (p) => { owned(p, args.sessionId); const grant = await requireGrant(p, 'terminal.session.status', args); return runtime.status(p, { ...args, grantId: grant.grantId }); }));
  server.tool('terminal_output_read', 'Read bounded stdout and stderr by separate provider-owned offsets.', { sessionId: z.string().min(1), stdoutOffset: z.number().int().safe().min(0).default(0), stderrOffset: z.number().int().safe().min(0).default(0), maxBytes: z.number().int().min(1).max(65536).default(16384) }, (args, extra) => invoke(extra, async (p) => { owned(p, args.sessionId); const grant = await requireGrant(p, 'terminal.output.read', args); return runtime.read(p, { ...args, grantId: grant.grantId }); }));
  server.tool('terminal_session_continue', 'Request provider-supported recovery or continuation for a delegated session.', { sessionId: z.string().min(1), requestId: z.string().uuid() }, (args, extra) => invoke(extra, async (p) => { owned(p, args.sessionId); const grant = await requireGrant(p, 'terminal.session.continue', args); return runtime.continue(p, { ...args, grantId: grant.grantId }); }));
  server.tool('terminal_session_cancel', 'Request cancellation through the canonical execution runtime.', { sessionId: z.string().min(1), reason: z.string().min(1).max(512) }, (args, extra) => invoke(extra, async (p) => { owned(p, args.sessionId); const grant = await requireGrant(p, 'terminal.execution.cancel', args); return runtime.cancel(p, { ...args, grantId: grant.grantId }); }));
  server.tool('terminal_session_terminate', 'Request session termination through the canonical execution runtime.', { sessionId: z.string().min(1) }, (args, extra) => invoke(extra, async (p) => { owned(p, args.sessionId); const grant = await requireGrant(p, 'terminal.session.terminate', args); const result = await runtime.terminate(p, { ...args, grantId: grant.grantId }); sessions.delete(args.sessionId); return result; }));
  server.tool('terminal_evidence_get', 'Retrieve evidence references from the canonical runtime/receipt boundary.', { sessionId: z.string().min(1) }, (args, extra) => invoke(extra, async (p) => { owned(p, args.sessionId); const grant = await requireGrant(p, 'terminal.evidence.read', args); return runtime.evidence(p, { ...args, grantId: grant.grantId }); }));
  return server;
}

export function createHttpService({ verifyToken = createTokenVerifier({ issuer: process.env.ZITADEL_ISSUER, audience: process.env.ZITADEL_AUDIENCE, jwksUrl: process.env.ZITADEL_JWKS_URL }), authorizeOperation, runtime = new RuntimeClient() } = {}) {
  const transports = new Map(); const sessions = new Map();
  const http = createServer(async (req, res) => {
    if (req.url === '/healthz' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store'
      });
      res.end(JSON.stringify({
        status: 'alive',
        service: 'leeway-universal-terminal'
      }));
      return;
    }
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
      const mcp = createTerminalServer({ verifyToken, authorizeOperation, runtime, sessions });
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
  const host = process.env.HOST ?? (process.env.PORT ? '0.0.0.0' : '127.0.0.1'); const port = Number(process.env.PORT ?? 4318);
  createHttpService().listen(port, host, () => process.stderr.write(`LeeWay Terminal MCP listening on ${host}:${port}/mcp\n`));
}
