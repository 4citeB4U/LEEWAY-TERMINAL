/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.TESTS
TAG: LEEWAY.TERMINAL.BOUNDARY.TESTS.V1
5WH: WHAT = Exercise auth, tenant, session and runtime failure boundaries. WHY = Prove fail-closed behavior before integration. WHO = Terminal maintainers. WHERE = test/terminal.test.mjs. WHEN = 2026-12-20. HOW = Node test runner with synthetic in-memory adapter only. LICENSE = MIT (pending owner confirmation).
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTokenVerifier } from '../src/auth.mjs';
import { RuntimeClient } from '../src/runtime-client.mjs';
import { createTerminalServer } from '../src/server.mjs';
import { createHttpService } from '../src/server.mjs';

test('identity configuration missing fails closed', async () => {
  await assert.rejects(createTokenVerifier({})('Bearer x'), /IDENTITY_BINDING_UNAVAILABLE/);
});

test('runtime configuration missing fails closed', async () => {
  await assert.rejects(new RuntimeClient().discover({ subject: 's', tenantId: 't' }), /RUNTIME_BINDING_UNAVAILABLE/);
});

test('runtime adapter forwards tenant and principal but not caller shell execution', async () => {
  let seen;
  const client = new RuntimeClient({ baseUrl: 'https://runtime.invalid', serviceToken: 'fixture', fetchImpl: async (url, init) => {
    seen = { url, init }; return new Response(JSON.stringify({ state: 'ACCEPTED' }), { status: 200 });
  } });
  const result = await client.submit({ subject: 'user1', tenantId: 'tenant1' }, { sessionId: 's/1', command: 'echo fixture', requestId: 'r' });
  assert.equal(result.state, 'ACCEPTED');
  assert.match(seen.url, /sessions\/s%2F1\/commands$/);
  assert.equal(seen.init.headers['x-leeway-tenant'], 'tenant1');
  assert.equal(seen.init.headers['x-leeway-subject'], 'user1');
});

test('missing runtime denies execution and reports non-authoritative discovery state', async () => {
  const runtime = new RuntimeClient();
  const server = createTerminalServer({ verifyToken: async () => ({ subject: 'u1', tenantId: 't1' }), runtime });
  const discover = server._registeredTools.terminal_capabilities;
  assert.ok(discover, 'capability tool registered');
  const answer = await discover.handler({}, { requestInfo: { headers: {} } });
  assert.equal(JSON.parse(answer.content[0].text).executionState, 'UNAVAILABLE');
  const create = server._registeredTools.terminal_session_create;
  const denied = await create.handler({ workId: 'w', capability: 'test', timeoutMs: 1000 }, { requestInfo: { headers: {} } });
  assert.equal(denied.isError, true);
  assert.match(denied.content[0].text, /RUNTIME_BINDING_UNAVAILABLE/);
});

test('session ownership is tenant and subject scoped before delegated read', async () => {
  let reads = 0;
  const runtime = { discover: async () => ({}), create: async () => ({ sessionId: 'sid' }), submit: async () => ({}), read: async () => { reads++; return {}; }, cancel: async () => ({}), terminate: async () => ({}), evidence: async () => ({}) };
  let principal = { subject: 'owner', tenantId: 'tenant-a' };
  const server = createTerminalServer({ verifyToken: async () => principal, runtime });
  const create = server._registeredTools.terminal_session_create;
  const read = server._registeredTools.terminal_output_read;
  const extra = { requestInfo: { headers: {} } };
  await create.handler({ workId: 'w', capability: 'c', timeoutMs: 1000 }, extra);
  principal = { subject: 'other', tenantId: 'tenant-a' };
  const denied = await read.handler({ sessionId: 'sid', cursor: 0, maxBytes: 10 }, extra);
  assert.equal(denied.isError, true);
  assert.equal(reads, 0);
});

test('tool discovery includes lifecycle, output and evidence interfaces', () => {
  const server = createTerminalServer({ verifyToken: async () => ({ subject: 'u', tenantId: 't' }), runtime: new RuntimeClient() });
  const names = Object.keys(server._registeredTools);
  assert.deepEqual(names, ['terminal_capabilities', 'terminal_session_create', 'terminal_command_submit', 'terminal_output_read', 'terminal_session_cancel', 'terminal_session_terminate', 'terminal_evidence_get']);
});

test('Streamable HTTP MCP initializes and returns actual tool discovery', async (t) => {
  const service = createHttpService({ verifyToken: async () => ({ subject: 'u', tenantId: 't' }), runtime: new RuntimeClient() });
  await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => service.close(resolve)));
  const address = service.address(); const url = `http://127.0.0.1:${address.port}/mcp`;
  const init = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test-client', version: '1' } } }) });
  assert.equal(init.status, 200);
  const sessionId = init.headers.get('mcp-session-id'); assert.ok(sessionId);
  const discovered = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-session-id': sessionId },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) });
  assert.equal(discovered.status, 200);
  const payload = await discovered.text();
  for (const name of ['terminal_capabilities', 'terminal_session_create', 'terminal_command_submit', 'terminal_output_read', 'terminal_session_cancel', 'terminal_session_terminate', 'terminal_evidence_get']) assert.match(payload, new RegExp(name));
});

