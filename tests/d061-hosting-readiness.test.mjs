/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.TESTS.HOSTING
TAG: LEEWAY.D061.HOSTING.READINESS
5WH: WHAT = Test real HTTP liveness and route boundaries.
WHY = Qualify portable hosting without claiming execution readiness.
WHO = Terminal engineering contributors.
WHERE = tests/d061-hosting-readiness.test.mjs.
WHEN = 2026-12-20.
HOW = Node test runner and ephemeral HTTP listener.
LICENSE = Existing repository terms preserved.
*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHttpService } from '../src/server.mjs';

test('real HTTP liveness is separate from execution readiness', async () => {
  const service = createHttpService({
    verifyToken: async () => {
      throw new Error('AUTHENTICATION_REQUIRED');
    }
  });

  service.listen(0, '127.0.0.1');
  await once(service, 'listening');

  try {
    const base = `http://127.0.0.1:${service.address().port}`;

    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);

    const body = await health.json();
    assert.equal(body.status, 'alive');
    assert.equal(body.service, 'leeway-universal-terminal');
    assert.equal(Object.hasOwn(body, 'executionReady'), false);

    const unknown = await fetch(`${base}/unknown`);
    assert.equal(unknown.status, 404);

    const denied = await fetch(`${base}/healthz`, {
      method: 'POST'
    });
    assert.equal(denied.status, 404);

    const invalid = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list'
      })
    });

    assert.equal(invalid.status, 400);
  } finally {
    service.closeAllConnections();
    await new Promise(resolve => service.close(resolve));
  }
});