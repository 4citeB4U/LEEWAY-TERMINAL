/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.TESTS
TAG: LEEWAY.TERMINAL.BOUNDARY.TESTS.V1
5WH: WHAT = Exercise auth, tenant, session and runtime failure boundaries. WHY = Prove fail-closed behavior before integration. WHO = Terminal maintainers. WHERE = test/terminal.test.mjs. WHEN = 2026-12-20. HOW = Node test runner with synthetic in-memory adapter only. LICENSE = MIT (pending owner confirmation).
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { exportJWK, SignJWT } from 'jose';
import { createTokenVerifier, principalFromVerifiedPayload } from '../src/auth.mjs';
import { DeviceBridgeSessionAdapter, RuntimeClient } from '../src/runtime-client.mjs';
import { createTerminalServer } from '../src/server.mjs';
import { createHttpService } from '../src/server.mjs';

test('identity configuration missing fails closed', async () => {
  await assert.rejects(createTokenVerifier({})('Bearer x'), /IDENTITY_BINDING_UNAVAILABLE/);
});

test('ZITADEL tenant resolves only from resource-owner claim and Creator claim cannot replace execution scope', () => {
  const base = { sub: 'subject-a', 'urn:zitadel:iam:user:resourceowner:id': 'tenant-a', scope: 'openid terminal.execute', creator: true };
  assert.equal(principalFromVerifiedPayload(base).tenantId, 'tenant-a');
  assert.throws(() => principalFromVerifiedPayload({ ...base, scope: 'openid', 'urn:zitadel:iam:user:resourceowner:id': undefined, tenant_id: 'tenant-a' }), /PRINCIPAL_OR_TENANT_MISSING/);
  assert.throws(() => principalFromVerifiedPayload({ ...base, scope: 'openid' }), /EXECUTION_SCOPE_REQUIRED/);
});

test('signed Zitadel access tokens validate issuer, audience, expiry, tenant and mandatory execution scope', async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = await exportJWK(publicKey);
  jwk.kid = 'fixture-k1'; jwk.alg = 'RS256'; jwk.use = 'sig';
  const jwksServer = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => jwksServer.close(resolve)));
  const issuer = 'https://issuer.fixture.invalid';
  const verifier = createTokenVerifier({ issuer, audience: 'terminal-client', jwksUrl: `http://127.0.0.1:${jwksServer.address().port}/jwks` });
  const token = async ({ iss = issuer, aud = 'terminal-client', exp = '1h', scope = 'openid terminal.execute', tenant = 'tenant-a', creator = false } = {}) => {
    const builder = new SignJWT({ scope, 'urn:zitadel:iam:user:resourceowner:id': tenant, creator })
      .setProtectedHeader({ alg: 'RS256', kid: 'fixture-k1' }).setIssuer(iss).setAudience(aud).setSubject('user-a').setIssuedAt();
    builder.setExpirationTime(exp);
    return builder.sign(privateKey);
  };
  const accepted = await verifier(`Bearer ${await token()}`);
  assert.equal(accepted.tenantId, 'tenant-a');
  assert.ok(accepted.scopes.includes('terminal.execute'));
  const rejectToken = async (options, expected) => {
    const signed = await token(options);
    await assert.rejects(() => verifier(`Bearer ${signed}`), expected);
  };
  await rejectToken({ iss: 'https://wrong.fixture.invalid' }, /INVALID_ACCESS_TOKEN/);
  await rejectToken({ aud: 'wrong-client' }, /INVALID_ACCESS_TOKEN/);
  await rejectToken({ exp: '0s' }, /INVALID_ACCESS_TOKEN/);
  await rejectToken({ scope: 'openid', creator: true }, /EXECUTION_SCOPE_REQUIRED/);
  await rejectToken({ tenant: null }, /INVALID_ACCESS_TOKEN|PRINCIPAL_OR_TENANT_MISSING/);
});

test('runtime configuration missing fails closed', async () => {
  await assert.rejects(new RuntimeClient().discover({ subject: 's', tenantId: 't' }), /RUNTIME_BINDING_UNAVAILABLE/);
});

test('runtime adapter delegates only through explicitly injected owner binding', async () => {
  let seen;
  const client = new RuntimeClient({ delegate: async call => { seen = call; return { state: 'ACCEPTED' }; } });
  const result = await client.submit({ subject: 'user1', tenantId: 'tenant1' }, { sessionId: 's/1', command: 'echo fixture', requestId: 'r' });
  assert.equal(result.state, 'ACCEPTED');
  assert.equal(seen.operation, 'submit');
  assert.equal(seen.principal.tenantId, 'tenant1');
  assert.equal(seen.input.command, 'echo fixture');
});

test('Device Bridge adapter maps to the published device session MCP tools with split output', async () => {
  const calls = [];
  const mcpClient = { callTool: async request => {
    calls.push(request);
    const result = request.name === 'bridge_capabilities'
      ? { deviceId: 'owner-scoped-fixture-device', capabilities: ['device.session.start', 'device.session.read', 'device.session.input', 'device.session.stop'], identityVerified: true, executionAdmission: 'NOT_CONFERRED_BY_DISCOVERY' }
      : request.name === 'device_session_start' ? { sessionId: 'fixture-session' }
        : request.name === 'device_session_read' ? { state: 'RUNNING', stdout: { text: 'out' }, stderr: { text: 'err' } }
          : { state: 'ACCEPTED' };
    return { content: [{ type: 'text', text: JSON.stringify(request.name === 'bridge_capabilities' ? result : { ok: true, result }) }] };
  } };
  const bridge = new DeviceBridgeSessionAdapter({ mcpClient, deviceId: 'owner-scoped-fixture-device' });
  const discovered = await bridge.discover();
  assert.equal(discovered.executionAdmission, 'NOT_CONFERRED_BY_DISCOVERY');
  await bridge.create({}, { executable: 'node', arguments: ['-e', 'fixture'], cwd: '.', timeoutMs: 30000 });
  await bridge.submit({}, { sessionId: 'fixture-session', command: 'fixture input' });
  const status = await bridge.status({}, { sessionId: 'fixture-session' });
  const output = await bridge.read({}, { sessionId: 'fixture-session', stdoutOffset: 0, stderrOffset: 0, maxBytes: 1024 });
  await bridge.cancel({}, { sessionId: 'fixture-session' });
  assert.equal(output.stdout.text, 'out');
  assert.equal(output.stderr.text, 'err');
  assert.equal(status.state, 'RUNNING');
  assert.equal(status.stdout, undefined, 'status does not expose output');
  await assert.rejects(bridge.continue({}, { sessionId: 'fixture-session' }), /DEVICE_BRIDGE_CONTINUATION_UNSUPPORTED/);
  assert.deepEqual(calls.map(x => x.name), ['bridge_capabilities', 'device_session_start', 'device_session_input', 'device_session_read', 'device_session_read', 'device_session_stop']);
  assert.equal(calls[1].arguments.arguments.arguments[0], '-e');
  await assert.rejects(bridge.evidence({}, { sessionId: 'fixture-session' }), /DEVICE_BRIDGE_RECEIPT_INTERFACE_UNAVAILABLE/);
  const unavailable = new DeviceBridgeSessionAdapter({ mcpClient: { callTool: async () => { throw new Error('fixture transport unavailable'); } }, deviceId: 'owner-scoped-fixture-device' });
  await assert.rejects(unavailable.discover(), /DEVICE_BRIDGE_UNAVAILABLE/);
});

test('Creator authorization cannot be inferred from token claims and expired grants are denied', async () => {
  const now = Date.now();
  const principal = { subject: 'u1', tenantId: 't1', creator: true };
  const runtime = { create: async () => ({ sessionId: 'must-not-run' }) };
  const server = createTerminalServer({ verifyToken: async () => principal, runtime });
  const create = server._registeredTools.terminal_session_create;
  const denied = await create.handler({ workId: 'w', executable: 'node', arguments: [], cwd: '.', timeoutMs: 1000 }, { requestInfo: { headers: {} } });
  assert.equal(denied.isError, true);
  assert.match(denied.content[0].text, /CREATOR_GRANT_AUTHORITY_UNAVAILABLE/);

  const expired = createTerminalServer({ verifyToken: async () => principal, runtime, authorizeOperation: async ({ principal: p, operation }) => ({ state: 'AUTHORIZED', principal: p.subject, tenantId: p.tenantId, operation, grantId: 'grant-fixture', expiresAt: new Date(now - 1000).toISOString() }) })._registeredTools.terminal_session_create;
  const expiredResult = await expired.handler({ workId: 'w', executable: 'node', arguments: [], cwd: '.', timeoutMs: 1000 }, { requestInfo: { headers: {} } });
  assert.equal(expiredResult.isError, true);
  assert.match(expiredResult.content[0].text, /CREATOR_GRANT_DENIED/);

  const revoked = createTerminalServer({ verifyToken: async () => principal, runtime, authorizeOperation: async ({ principal: p, operation }) => ({ state: 'REVOKED', principal: p.subject, tenantId: p.tenantId, operation, grantId: 'revoked-fixture-grant', expiresAt: new Date(Date.now() + 60_000).toISOString() }) })._registeredTools.terminal_session_create;
  const revokedResult = await revoked.handler({ workId: 'w', executable: 'node', arguments: [], cwd: '.', timeoutMs: 1000 }, { requestInfo: { headers: {} } });
  assert.equal(revokedResult.isError, true);
  assert.match(revokedResult.content[0].text, /CREATOR_GRANT_DENIED/);
});

test('missing runtime denies execution and reports non-authoritative discovery state', async () => {
  const runtime = new RuntimeClient();
  const authorizeOperation = async ({ principal, operation }) => ({ state: 'AUTHORIZED', principal: principal.subject, tenantId: principal.tenantId, operation, grantId: 'fixture-grant', expiresAt: new Date(Date.now() + 60_000).toISOString() });
  const server = createTerminalServer({ verifyToken: async () => ({ subject: 'u1', tenantId: 't1' }), authorizeOperation, runtime });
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
  const authorizeOperation = async ({ principal: p, operation }) => ({ state: 'AUTHORIZED', principal: p.subject, tenantId: p.tenantId, operation, grantId: 'fixture-grant', expiresAt: new Date(Date.now() + 60_000).toISOString() });
  const server = createTerminalServer({ verifyToken: async () => principal, authorizeOperation, runtime });
  const create = server._registeredTools.terminal_session_create;
  const read = server._registeredTools.terminal_output_read;
  const extra = { requestInfo: { headers: {} } };
  await create.handler({ workId: 'w', executable: 'node', arguments: [], cwd: '.', timeoutMs: 1000 }, extra);
  principal = { subject: 'other', tenantId: 'tenant-a' };
  const denied = await read.handler({ sessionId: 'sid', stdoutOffset: 0, stderrOffset: 0, maxBytes: 10 }, extra);
  assert.equal(denied.isError, true);
  principal = { subject: 'owner', tenantId: 'tenant-b' };
  const crossTenant = await read.handler({ sessionId: 'sid', stdoutOffset: 0, stderrOffset: 0, maxBytes: 10 }, extra);
  assert.equal(crossTenant.isError, true);
  assert.equal(reads, 0);
});

test('execution requests are duplicate-protected per tenant, principal and session', async () => {
  let submits = 0;
  const principal = { subject: 'owner', tenantId: 'tenant-a' };
  const runtime = { create: async () => ({ sessionId: 'sid' }), submit: async () => { submits++; return { state: 'ACCEPTED' }; } };
  const authorizeOperation = async ({ principal: p, operation }) => ({ state: 'AUTHORIZED', principal: p.subject, tenantId: p.tenantId, operation, grantId: 'fixture-grant', expiresAt: new Date(Date.now() + 60_000).toISOString() });
  const server = createTerminalServer({ verifyToken: async () => principal, authorizeOperation, runtime });
  const extra = { requestInfo: { headers: {} } };
  await server._registeredTools.terminal_session_create.handler({ workId: 'w', executable: 'node', arguments: [], cwd: '.', timeoutMs: 1000 }, extra);
  const args = { sessionId: 'sid', command: 'fixture', requestId: 'a9d4f7ce-f156-4a7e-945e-65d29daa314a' };
  const submit = server._registeredTools.terminal_command_submit;
  assert.equal((await submit.handler(args, extra)).isError, undefined);
  const duplicate = await submit.handler(args, extra);
  assert.equal(duplicate.isError, true);
  assert.match(duplicate.content[0].text, /DUPLICATE_EXECUTION_REQUEST/);
  assert.equal(submits, 1);
});

test('tool discovery includes lifecycle, status, continuation, output and evidence interfaces', () => {
  const server = createTerminalServer({ verifyToken: async () => ({ subject: 'u', tenantId: 't' }), runtime: new RuntimeClient() });
  const names = Object.keys(server._registeredTools);
  assert.deepEqual(names, ['terminal_capabilities', 'terminal_session_create', 'terminal_command_submit', 'terminal_session_status', 'terminal_output_read', 'terminal_session_continue', 'terminal_session_cancel', 'terminal_session_terminate', 'terminal_evidence_get']);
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
  for (const name of ['terminal_capabilities', 'terminal_session_create', 'terminal_command_submit', 'terminal_session_status', 'terminal_output_read', 'terminal_session_continue', 'terminal_session_cancel', 'terminal_session_terminate', 'terminal_evidence_get']) assert.match(payload, new RegExp(name));
});
