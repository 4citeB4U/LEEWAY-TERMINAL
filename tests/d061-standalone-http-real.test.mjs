/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.REAL.HTTP.TEST
TAG: LEEWAY.D061.STANDALONE.TRANSPORT.TEST.V1
WHAT: Exercise actual HTTP listener and fail-closed boundary.
WHY: Verify real transport without fabricated credentials.
WHO: Terminal engineering.
WHERE: tests/d061-standalone-http-real.test.mjs.
WHEN: D061 Stage 04.6.7.
HOW: Actual loopback HTTP requests.
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

import {
  createStandaloneHttpService
} from '../src/standalone-mcp.mjs';

test('real HTTP health and protected MCP boundary', async () => {
  const server = createStandaloneHttpService({
    issuer: '',
    audience: '',
    projectId: '',
    jwksUrl: '',
    resourceUrl: ''
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const origin =
      `http://127.0.0.1:${server.address().port}`;

    const health = await fetch(`${origin}/healthz`);

    assert.equal(health.status, 200);

    const body = await health.json();

    assert.equal(body.status, 'alive');
    assert.equal(body.identityConfigured, false);
    assert.equal(body.externalRuntimeRequired, false);
    assert.equal(body.deviceBridgeRequired, false);

    const denied = await fetch(`${origin}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: {
            name: 'd061-real-http-test',
            version: '1.0.0'
          }
        }
      })
    });

    assert.equal(denied.status, 503);

    const metadata = await fetch(
      `${origin}/.well-known/oauth-protected-resource/mcp`
    );

    assert.equal(metadata.status, 503);

    const unknown = await fetch(`${origin}/unknown`);
    assert.equal(unknown.status, 404);

  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
