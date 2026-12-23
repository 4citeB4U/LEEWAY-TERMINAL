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

test('OpenAI domain challenge returns the configured token', async () => {
  const server = createStandaloneHttpService({
    issuer: '',
    audience: '',
    projectId: '',
    jwksUrl: '',
    resourceUrl: '',
    openaiVerificationToken: 'd061-test-verification-token'
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(
      `${origin}/.well-known/openai-apps-challenge`
    );

    assert.equal(response.status, 200);
    assert.match(
      response.headers.get('content-type'),
      /text\/plain/
    );
    assert.equal(
      await response.text(),
      'd061-test-verification-token'
    );
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('OpenAI domain challenge fails closed when no token is configured', async () => {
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
    const origin = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(
      `${origin}/.well-known/openai-apps-challenge`
    );

    assert.equal(response.status, 503);
    assert.equal(
      (await response.json()).error,
      'DOMAIN_VERIFICATION_NOT_CONFIGURED'
    );
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('browser CORS is exact-origin, preflight-only, and does not bypass authorization', async () => {
  const pagesOrigin = 'https://4citeb4u.github.io';
  const server = createStandaloneHttpService({
    issuer: '',
    audience: '',
    projectId: '',
    jwksUrl: '',
    resourceUrl: '',
    browserOrigins: [pagesOrigin]
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const endpoint = `http://127.0.0.1:${server.address().port}/mcp`;
    const preflight = await fetch(endpoint, {
      method: 'OPTIONS',
      headers: {
        origin: pagesOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-headers':
          'authorization,content-type,mcp-protocol-version,mcp-session-id'
      }
    });

    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      pagesOrigin
    );
    assert.match(
      preflight.headers.get('access-control-allow-headers'),
      /authorization/i
    );
    assert.equal(
      preflight.headers.get('access-control-allow-credentials'),
      null
    );

    const foreignOrigin = await fetch(endpoint, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://untrusted.example',
        'access-control-request-method': 'POST'
      }
    });

    assert.equal(foreignOrigin.status, 403);
    assert.equal(
      foreignOrigin.headers.get('access-control-allow-origin'),
      null
    );

    const unsupportedHeader = await fetch(endpoint, {
      method: 'OPTIONS',
      headers: {
        origin: pagesOrigin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'x-unapproved-header'
      }
    });
    assert.equal(unsupportedHeader.status, 403);

    const unauthenticated = await fetch(endpoint, {
      method: 'POST',
      headers: {
        origin: pagesOrigin,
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
            name: 'd061-cors-test',
            version: '1.0.0'
          }
        }
      })
    });

    assert.equal(unauthenticated.status, 503);
    assert.equal(
      unauthenticated.headers.get('access-control-allow-origin'),
      pagesOrigin
    );
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('browser CORS configuration rejects wildcard and non-origin values', () => {
  for (const browserOrigin of [
    '*',
    'https://4citeb4u.github.io/path',
    'http://4citeb4u.github.io'
  ]) {
    assert.throws(() => createStandaloneHttpService({
      issuer: '',
      audience: '',
      projectId: '',
      jwksUrl: '',
      resourceUrl: '',
      browserOrigins: [browserOrigin]
    }), /INVALID_BROWSER_ORIGIN/);
  }
});

test('resource audience is required before metadata or MCP is ready', async () => {
  const issuer = 'https://issuer.example';
  const server = createStandaloneHttpService({
    issuer,
    audience: '397622361785898800',
    projectId: '404980627817914549',
    jwksUrl: `${issuer}/oauth/v2/keys`,
    resourceUrl: 'https://terminal.example/mcp'
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const health = await (await fetch(`${origin}/healthz`)).json();
    assert.equal(health.identityConfigured, false);

    const metadata = await fetch(
      `${origin}/.well-known/oauth-protected-resource/mcp`
    );
    assert.equal(metadata.status, 503);
    assert.equal((await metadata.json()).error, 'RESOURCE_BINDING_UNAVAILABLE');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
