/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.HTTP.AUTH.TESTS
TAG: LEEWAY.TERMINAL.HTTP.AUTH.TESTS.V1
5WH: WHAT = Test the standalone MCP authorization boundary. WHY = Prevent cross-principal access and publish resource metadata. WHO = Terminal maintainers. WHERE = test/http-auth.test.mjs. WHEN = 2026-12-19. HOW = Exercise local HTTP and MCP clients with synthetic identities. LICENSE = MIT (pending owner confirmation).
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpService } from '../src/server.mjs';

test('standalone MCP advertises its resource and enforces identity per session', { timeout: 15000 }, async (t) => {
  const http = createHttpService({
    oauth: { resourceUrl: 'https://terminal.example/mcp', issuer: 'https://identity.example' },
    verifyToken: async (value) => {
      if (value === 'Bearer alice') return { subject: 'alice', tenantId: 'tenant-1' };
      if (value === 'Bearer bob') return { subject: 'bob', tenantId: 'tenant-1' };
      if (value === 'Bearer other-tenant') return { subject: 'alice', tenantId: 'tenant-2' };
      throw new Error('invalid');
    }
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + http.address().port;
  const client = new Client({ name: 'auth-test', version: '1' });
  t.after(async () => {
    await client.close();
    http.closeAllConnections();
    await new Promise(resolve => http.close(resolve));
  });
  const metadata = await fetch(base + '/.well-known/oauth-protected-resource/mcp');
  assert.equal(metadata.status, 200);
  assert.deepEqual(await metadata.json(), {
    resource: 'https://terminal.example/mcp',
    authorization_servers: ['https://identity.example'],
    bearer_methods_supported: ['header'], resource_name: 'LeeWay Universal Terminal'
  });
  const missing = await fetch(base + '/mcp', { method: 'POST' });
  assert.equal(missing.status, 401);
  assert.match(missing.headers.get('www-authenticate'), /resource_metadata="https:\/\/terminal\.example\/\.well-known\/oauth-protected-resource\/mcp"/);
  const badOrigin = await fetch(base + '/mcp', { headers: { authorization: 'Bearer alice', origin: 'https://untrusted.example' } });
  assert.equal(badOrigin.status, 403);
  const transport = new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
    requestInit: { headers: { authorization: 'Bearer alice' } }
  });
  await client.connect(transport);
  const listed = await client.listTools();
  assert.equal(listed.tools.length, 7);
  assert.ok(transport.sessionId);
  for (const token of ['bob', 'other-tenant']) {
    const response = await fetch(base + '/mcp', { headers: {
      authorization: 'Bearer ' + token, 'mcp-session-id': transport.sessionId, accept: 'text/event-stream'
    } });
    assert.equal(response.status, 404);
  }
});

test('unconfigured public identity fails closed', async (t) => {
  const http = createHttpService({ oauth: {} });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    http.closeAllConnections();
    await new Promise(resolve => http.close(resolve));
  });
  const response = await fetch('http://127.0.0.1:' + http.address().port + '/mcp', { method: 'POST' });
  assert.equal(response.status, 503);
});

test('JWT verification requires signed, unexpired tokens for the configured issuer and audience', async (t) => {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose');
  const { createServer } = await import('node:http');
  const { createTokenVerifier } = await import('../src/auth.mjs');
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256', use: 'sig' };
  const keys = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise(resolve => keys.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    keys.closeAllConnections();
    await new Promise(resolve => keys.close(resolve));
  });
  const base = 'http://127.0.0.1:' + keys.address().port;
  const verifier = createTokenVerifier({
    issuer: base, audience: 'terminal-audience', jwksUrl: base + '/keys', allowInsecureLoopback: true
  });
  const token = async (audience, expiry, claims = { 'urn:zitadel:iam:user:resourceowner:id': 'tenant-1', scope: 'openid' }) => {
    let jwt = new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(base).setSubject('alice').setAudience(audience);
    if (expiry) jwt = jwt.setExpirationTime(expiry);
    return jwt.sign(privateKey);
  };
  const principal = await verifier('Bearer ' + await token('terminal-audience', '5m'));
  assert.equal(principal.subject, 'alice');
  assert.equal(principal.tenantId, 'tenant-1');
  await assert.rejects(verifier('Bearer ' + await token('terminal-audience', '5m', { org_id: 'tenant-1', tenant_id: 'tenant-1', creator: true })), /PRINCIPAL_OR_TENANT_MISSING/);
  for (const invalid of [await token('other', '5m'), await token('terminal-audience', '-1m'), await token('terminal-audience')]) {
    await assert.rejects(verifier('Bearer ' + invalid), /INVALID_ACCESS_TOKEN/);
  }
});

test('operation grants must match the exact request before delegation', { timeout: 15000 }, async (t) => {
  let mode = 'mismatch';
  let calls = 0;
  const http = createHttpService({
    oauth: { resourceUrl: 'https://terminal.example/mcp', issuer: 'https://identity.example', scopes: ['openid'] },
    verifyToken: async () => ({ subject: 'alice', tenantId: 'tenant-1', scopes: [] }),
    authorizeOperation: async ({ principal, operation, inputSha256 }) => ({
      state: 'AUTHORIZED', principal: principal.subject, tenantId: principal.tenantId,
      operation, inputSha256: mode === 'mismatch' ? 'wrong' : inputSha256,
      grantId: 'fixture-grant', expiresAt: new Date(Date.now() + (mode === 'expired' ? -1000 : 60000)).toISOString()
    }),
    runtime: { submit: async (_principal, input) => { calls++; return { grantId: input.grantId }; } }
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const client = new Client({ name: 'grant-test', version: '1' });
  t.after(async () => {
    await client.close();
    http.closeAllConnections();
    await new Promise(resolve => http.close(resolve));
  });
  const base = 'http://127.0.0.1:' + http.address().port;
  const metadata = await (await fetch(base + '/.well-known/oauth-protected-resource/mcp')).json();
  assert.deepEqual(metadata.scopes_supported, ['openid']);
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
    requestInit: { headers: { authorization: 'Bearer fixture' } }
  }));
  const call = () => client.callTool({ name: 'terminal_command_submit', arguments: { command: 'fixture', requestId: 'test-1' } });
  assert.equal((await call()).isError, true);
  mode = 'expired';
  assert.equal((await call()).isError, true);
  assert.equal(calls, 0);
  mode = 'valid';
  assert.notEqual((await call()).isError, true);
  assert.equal(calls, 1);
});
