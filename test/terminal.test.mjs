/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.TESTS
TAG: LEEWAY.TERMINAL.BOUNDARY.TESTS.V1
5WH: WHAT = Exercise MCP transport and authorization boundaries. WHY = Prove fail-closed delegation. WHO = Terminal maintainers. WHERE = test/terminal.test.mjs. WHEN = 2026-12-20. HOW = Node test runner with synthetic MCP transport fixtures. LICENSE = MIT (pending owner confirmation).
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTokenVerifier } from '../src/auth.mjs';
import { RuntimeClient, RuntimeUnavailable } from '../src/runtime-client.mjs';
import { createTerminalServer } from '../src/server.mjs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { createServer } from 'node:http';
import { z } from 'zod';

const principal = (scopes = []) => ({ subject: 'user1', tenantId: 'tenant1', scopes, audience: 'https://terminal.example/mcp' });

test('identity configuration missing fails closed', async () => {
  await assert.rejects(createTokenVerifier({})('Bearer x'), /IDENTITY_BINDING_UNAVAILABLE/);
});
test('discovery requires a trusted upstream credential binding', async () => {
  await assert.rejects(new RuntimeClient().discover(principal()), /RUNTIME_BINDING_UNAVAILABLE/);
  const client = new RuntimeClient({ endpoint: 'https://runtime.example/mcp', upstreamAudience: 'runtime',
    credentialProvider: async () => ({ token: 'secret', audience: 'other' }),
    fetchImpl: async () => { throw Error('must not connect'); } });
  await assert.rejects(client.discover(principal()), /UPSTREAM_CREDENTIAL_BINDING_UNAVAILABLE/);
});
test('execution grant and missing command binding fail before transport', async () => {
  let calls = 0;
  const client = new RuntimeClient({ endpoint: 'https://runtime.example/mcp', upstreamAudience: 'runtime',
    credentialProvider: async () => { calls++; return { token: 'secret', audience: 'runtime' }; } });
  await assert.rejects(client.submit(principal([]), { command: 'x', requestId: 'corr-1' }), /CREATOR_GRANT_REQUIRED/);
  await assert.rejects(client.submit(principal(), { command: 'x', requestId: 'corr-1', grantId: 'fixture-grant' }), /CANONICAL_COMMAND_BINDING_UNAVAILABLE/);
  await assert.rejects(client.command(principal(), 'run-shell'), /UNSUPPORTED_RUNTIME_OPERATION/);
  assert.equal(calls, 0);
});
test('unbound session output and lifecycle are unavailable', async () => {
  const client = new RuntimeClient();
  await assert.rejects(client.create(principal(), {}), /CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE/);
  await assert.rejects(client.read(principal(), { sessionId: 's', cursor: 0 }), /CANONICAL_OUTPUT_BINDING_UNAVAILABLE/);
  await assert.rejects(client.cancel(principal(), {}), /CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE/);
  await assert.rejects(client.terminate(principal(), {}), /CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE/);
  await assert.rejects(client.evidence(principal(), {}), /CANONICAL_EVIDENCE_BINDING_UNAVAILABLE/);
  await assert.rejects(client.verify(principal(), {}), /CANONICAL_EVIDENCE_BINDING_UNAVAILABLE/);
});
test('Terminal registers seven stable tools', () => {
  const server = createTerminalServer({ verifyToken: async () => principal(), runtime: new RuntimeClient() });
  assert.deepEqual(Object.keys(server._registeredTools), ['terminal_capabilities', 'terminal_session_create', 'terminal_command_submit', 'terminal_output_read', 'terminal_session_cancel', 'terminal_session_terminate', 'terminal_evidence_get']);
});

test('actual MCP transport discovers catalog without inferring command bindings', { timeout: 15000 }, async (t) => {
  const transports = new Map();
  const owned = new Set();
  const sockets = new Set();
  const calls = [];
  const errors = [];
  let commandCalls = 0;
  let sessionCounter = 0;
  const bounded = async (operation, label, timeout = 3000) => {
    let timer;
    try {
      return await Promise.race([Promise.resolve().then(operation),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label}_TIMEOUT`)), timeout); })]);
    } finally { clearTimeout(timer); }
  };
  const http = createServer(async (req, res) => {
    try {
      const id = req.headers['mcp-session-id'];
      let transport = id ? transports.get(id) : null;
      if (!transport && !id && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const message = JSON.parse(body);
        if (!isInitializeRequest(message)) { res.writeHead(400).end(); return; }
        const upstream = new McpServer({ name: 'runtime-fixture', version: '1' });
        upstream.tool('runtime_health', 'health', {}, () => ({ content: [{ type: 'text', text: 'ok' }] }));
        upstream.tool('fixture_command', 'unconfirmed command', { command: z.string() }, () => {
          commandCalls++; return { content: [{ type: 'text', text: 'unexpected' }] };
        });
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => `fixture-session-${++sessionCounter}`,
          onsessioninitialized: (sid) => transports.set(sid, transport)
        });
        owned.add(transport);
        await upstream.connect(transport);
        await transport.handleRequest(req, res, message);
        return;
      }
      if (!transport) { res.writeHead(404).end(); return; }
      await transport.handleRequest(req, res);
    } catch (error) {
      errors.push(error.message);
      if (!res.headersSent) res.writeHead(500);
      if (!res.writableEnded) res.end();
    }
  });
  http.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  t.after(async () => {
    for (const transport of owned) await bounded(() => transport.close(), 'TRANSPORT_CLOSE');
    const shutdown = new Promise((resolve, reject) => http.close((error) => {
      if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') reject(error); else resolve();
    }));
    http.closeIdleConnections();
    http.closeAllConnections();
    await bounded(() => shutdown, 'HTTP_CLOSE');
    await bounded(async () => {
      while (sockets.size) await new Promise((resolve) => setTimeout(resolve, 10));
    }, 'SOCKET_RELEASE');
    assert.equal(http.listening, false);
    assert.equal(sockets.size, 0);
  });
  await bounded(() => new Promise((resolve, reject) => {
    http.once('error', reject); http.listen(0, '127.0.0.1', resolve);
  }), 'LISTEN');
  const client = new RuntimeClient({
    endpoint: `http://127.0.0.1:${http.address().port}/mcp`,
    upstreamAudience: 'runtime-fixture',
    credentialProvider: async () => ({ token: 'fixture-token', audience: 'runtime-fixture' }),
    fetchImpl: (url, init) => { calls.push(init); return fetch(url, init); }
  });
  const catalog = await bounded(() => client.discover(principal()), 'DISCOVERY', 5000);
  assert.equal(catalog.commandTool, null);
  assert.deepEqual(catalog.availableOperations, []);
  assert.ok(catalog.discoveredToolNames.includes('runtime_health'));
  assert.ok(catalog.discoveredToolNames.includes('fixture_command'));
  const before = calls.length;
  await assert.rejects(client.submit(principal(), { command: 'bounded', requestId: 'corr-99', grantId: 'fixture-grant' }), /CANONICAL_COMMAND_BINDING_UNAVAILABLE/);
  await assert.rejects(client.read(principal(), { sessionId: 's', cursor: 0 }), /CANONICAL_OUTPUT_BINDING_UNAVAILABLE/);
  assert.equal(calls.length, before);
  assert.equal(commandCalls, 0);
  assert.ok(calls.some((call) => new Headers(call.headers).get('authorization') === 'Bearer fixture-token'));
  assert.ok(calls.every((call) => call.signal.aborted));
  assert.deepEqual(errors, []);
});
