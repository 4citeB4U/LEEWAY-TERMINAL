/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.MCP.SERVER
TAG: LEEWAY.TERMINAL.MCP.INTERFACE.V1
5WH: WHAT = Expose bounded Terminal MCP tools. WHY = Let authorized assistants submit and observe permitted execution. WHO = External MCP clients and canonical LeeWay services. WHERE = src/server.mjs. WHEN = 2026-12-20. HOW = MCP Streamable HTTP, Zitadel token verification, tenant-scoped sessions and fail-closed Runtime delegation. LICENSE = MIT (pending owner confirmation).
*/
import { createHash, randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { createServer } from 'node:http';
import { bearerFromHeaders, createTokenVerifier } from './auth.mjs';
import { RuntimeClient } from './runtime-client.mjs';

export function createTerminalServer({ verifyToken, runtime, authorizeOperation }) {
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

  // This is a local adapter seam, not a replacement Creator authority.
  // The host must supply an authenticated decision bound to the exact request.
  const authorized = (extra, operation, input, fn) => invoke(extra, async (principal) => {
    const failure = code => Object.assign(new Error(code), { code });
    if (typeof authorizeOperation !== 'function') throw failure('CREATOR_GRANT_AUTHORITY_UNAVAILABLE');
    const inputSha256 = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    let decision;
    try { decision = await authorizeOperation({ principal, operation, input: structuredClone(input), inputSha256 }); }
    catch { throw failure('CREATOR_GRANT_DENIED'); }
    const expiresAt = Date.parse(decision?.expiresAt);
    if (decision?.state !== 'AUTHORIZED' || decision.principal !== principal.subject ||
        decision.tenantId !== principal.tenantId || decision.operation !== operation ||
        decision.inputSha256 !== inputSha256 || typeof decision.grantId !== 'string' ||
        !decision.grantId || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      throw failure('CREATOR_GRANT_DENIED');
    }
    return fn(principal, { ...input, grantId: decision.grantId });
  });

  server.tool('terminal_capabilities', 'Discover Terminal boundary state and delegated execution capabilities.', {}, (args, extra) => invoke(extra, async (p) => {
    let capabilities = null; let runtimeState = 'UNAVAILABLE';
    try { capabilities = await runtime.discover(p); runtimeState = 'UNBOUND'; } catch { /* fail closed; discovery remains available */ }
    return { identityState: 'TOKEN_REQUIRED_PER_REQUEST', executionState: runtimeState, capabilities };
  }));
  server.tool('terminal_session_create', 'Create an execution session only when the canonical runtime exposes the approved session operation.', { workId: z.string().min(1).max(128), capability: z.string().min(1).max(128), timeoutMs: z.number().int().min(100).max(900000).default(120000) }, (args, extra) => authorized(extra, 'terminal.session.create', args, (p, input) => runtime.create(p, input)));
  server.tool('terminal_command_submit', 'Submit only when a canonical Runtime Fabric command binding is available.', { command: z.string().min(1).max(32768), requestId: z.string().min(1).max(128) }, (args, extra) => authorized(extra, 'terminal.execution.submit', args, (p, input) => runtime.submit(p, input)));
  server.tool('terminal_output_read', 'Read output only through a confirmed canonical session-output binding.', { sessionId: z.string().min(1), cursor: z.number().int().min(0), maxBytes: z.number().int().min(1).max(65536).default(16384), requestId: z.string().min(1).max(128) }, (args, extra) => authorized(extra, 'terminal.output.read', args, (p, input) => runtime.read(p, input)));
  server.tool('terminal_session_cancel', 'Request cancellation only through a confirmed canonical lifecycle binding.', { sessionId: z.string().min(1), reason: z.string().min(1).max(512) }, (args, extra) => authorized(extra, 'terminal.execution.cancel', args, (p, input) => runtime.cancel(p, input)));
  server.tool('terminal_session_terminate', 'Request termination only through a confirmed canonical lifecycle binding.', { sessionId: z.string().min(1) }, (args, extra) => authorized(extra, 'terminal.session.terminate', args, (p, input) => runtime.terminate(p, input)));
  server.tool('terminal_evidence_get', 'Retrieve evidence only through a confirmed canonical evidence binding.', { sessionId: z.string().min(1) }, (args, extra) => authorized(extra, 'terminal.evidence.read', args, (p, input) => runtime.evidence(p, input)));
  return server;
}

// Publish RFC 9728 metadata for the configured public MCP resource.
// The public URL and issuer must come from the deployment's trusted configuration.
function protectedResourceConfig({ resourceUrl, issuer, allowedOrigins = [], scopes = [] } = {}) {
  try {
    const resource = new URL(resourceUrl);
    const authority = new URL(issuer);
    if (resource.protocol !== 'https:' || resource.pathname !== '/mcp' ||
        resource.username || resource.password || resource.search || resource.hash ||
        authority.protocol !== 'https:' || authority.username || authority.password ||
        authority.search || authority.hash) return null;
    const metadataPath = '/.well-known/oauth-protected-resource/mcp';
    return {
      resource: resource.href,
      issuer,
      metadataPath,
      metadataUrl: new URL(metadataPath, resource.origin).href,
      scopes,
      origins: new Set([resource.origin, ...allowedOrigins])
    };
  } catch { return null; }
}

export function createHttpService({
  verifyToken = createTokenVerifier({ issuer: process.env.ZITADEL_ISSUER, audience: process.env.LEEWAY_TERMINAL_AUDIENCE, jwksUrl: process.env.ZITADEL_JWKS_URL }),
  runtime = new RuntimeClient({ endpoint: process.env.LEEWAY_RUNTIME_MCP_ENDPOINT, upstreamAudience: process.env.LEEWAY_RUNTIME_MCP_AUDIENCE }),
  authorizeOperation,
  oauth = {
    resourceUrl: process.env.LEEWAY_TERMINAL_RESOURCE_URL,
    issuer: process.env.ZITADEL_ISSUER,
    scopes: (process.env.LEEWAY_TERMINAL_OAUTH_SCOPES ?? '').split(',').map(s => s.trim()).filter(Boolean),
    allowedOrigins: (process.env.LEEWAY_TERMINAL_ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean)
  }
} = {}) {
  const resource = protectedResourceConfig(oauth);
  const transports = new Map();
  const http = createServer(async (req, res) => {
    const reply = (status, body, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
      res.end(JSON.stringify(body));
    };
    try {
      const path = req.url?.split('?')[0];
      if (req.method === 'GET' && resource &&
          (path === resource.metadataPath || path === '/.well-known/oauth-protected-resource')) {
        reply(200, { resource: resource.resource, authorization_servers: [resource.issuer],
          bearer_methods_supported: ['header'], resource_name: 'LeeWay Universal Terminal',
          ...(resource.scopes.length ? { scopes_supported: resource.scopes } : {}) });
        return;
      }
      if (path !== '/mcp' || !['GET', 'POST', 'DELETE'].includes(req.method)) {
        reply(404, { error: 'NOT_FOUND' }); return;
      }
      if (!resource) { reply(503, { error: 'IDENTITY_BINDING_UNAVAILABLE' }); return; }
      if (req.headers.origin && !resource.origins.has(req.headers.origin)) {
        reply(403, { error: 'ORIGIN_NOT_ALLOWED' }); return;
      }
      const challenge = { 'www-authenticate': `Bearer resource_metadata="${resource.metadataUrl}"` };
      let principal;
      try {
        principal = await verifyToken(bearerFromHeaders(req.headers));
        if (!principal?.subject || !principal?.tenantId) throw new Error('PRINCIPAL_REQUIRED');
      } catch (error) {
        if (error.code === 'IDENTITY_BINDING_UNAVAILABLE') {
          reply(503, { error: error.code }); return;
        }
        reply(401, { error: 'UNAUTHORIZED' }, challenge); return;
      }
      const id = req.headers['mcp-session-id'];
      const session = id ? transports.get(id) : null;
      if (id && (!session || session.subject !== principal.subject || session.tenantId !== principal.tenantId)) {
        reply(404, { error: 'SESSION_NOT_FOUND' }); return;
      }
      if (session) { await session.transport.handleRequest(req, res); return; }
      if (req.method !== 'POST') { reply(400, { error: 'MCP_INITIALIZATION_REQUIRED' }); return; }
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 1_000_000) { reply(413, { error: 'REQUEST_TOO_LARGE' }); return; }
      }
      let message;
      try { message = JSON.parse(body); } catch { reply(400, { error: 'INVALID_JSON' }); return; }
      if (!isInitializeRequest(message)) { reply(400, { error: 'MCP_INITIALIZATION_REQUIRED' }); return; }
      const sessionId = randomUUID();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => sessionId,
        onsessioninitialized: value => transports.set(value, {
          transport, subject: principal.subject, tenantId: principal.tenantId
        })
      });
      transport.onclose = () => transports.delete(sessionId);
      const mcp = createTerminalServer({ verifyToken, runtime, authorizeOperation });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, message);
    } catch {
      if (!res.headersSent) reply(500, { error: 'REQUEST_FAILED' });
      else if (!res.writableEnded) res.end();
    }
  });
  return http;
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}`) {
  const host = process.env.HOST ?? '127.0.0.1'; const port = Number(process.env.PORT ?? 4318);
  createHttpService().listen(port, host, () => process.stderr.write(`LeeWay Terminal MCP listening on ${host}:${port}/mcp\n`));
}
