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

const principal = (scopes = ['device.bridge.execute']) => ({ subject: 'user1', tenantId: 'tenant1', scopes, upstreamToken: 'fixture-token', audience: 'https://runtime.example/mcp' });

test('identity configuration missing fails closed', async () => { await assert.rejects(createTokenVerifier({})('Bearer x'), /IDENTITY_BINDING_UNAVAILABLE/); });
test('runtime configuration and unconfirmed tool binding fail closed', async () => {
  await assert.rejects(new RuntimeClient().discover(principal()), /RUNTIME_BINDING_UNAVAILABLE/);
  await assert.rejects(new RuntimeClient({ endpoint: 'https://runtime.example/mcp', appId: 'terminal' }).discover(principal()), /RUNTIME_BINDING_UNAVAILABLE/);
});
test('missing execution scope is denied before upstream transport', async () => {
  let calls = 0;
  const client = new RuntimeClient({ endpoint: 'https://runtime.example/mcp', appId: 'terminal', commandToolName: 'fixture_command', fetchImpl: async () => { calls++; throw Error('must not connect'); } });
  await assert.rejects(client.submit(principal([]), { command: 'x', requestId: 'corr-1' }), /EXECUTION_SCOPE_REQUIRED/);
  assert.equal(calls, 0);
});
test('unresolved session lifecycle and evidence operations are explicitly unavailable', async () => {
  const client = new RuntimeClient();
  await assert.rejects(client.create(principal(), {}), /CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE/);
  await assert.rejects(client.cancel(principal(), {}), /CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE/);
  await assert.rejects(client.terminate(principal(), {}), /CANONICAL_SESSION_LIFECYCLE_UNAVAILABLE/);
  await assert.rejects(client.evidence(principal(), {}), /CANONICAL_EVIDENCE_BINDING_UNAVAILABLE/);
});
test('supported command envelope includes authority, tenant, principal and correlation', async () => {
  const client = new RuntimeClient({ endpoint: 'https://runtime.example/mcp', appId: 'terminal-app', commandToolName: 'fixture_command' });
  const request = client.envelope(principal(), 'execute', { command: 'bounded operation' }, 'corr-42');
  assert.deepEqual(request, { applicationId: 'terminal-app', operation: 'execute', authorityTier: 'OPERATE', traceId: 'corr-42', args: { command: 'bounded operation', actorPrincipal: 'user1', tenantId: 'tenant1' }, skillWeave: [] });
  assert.throws(() => client.envelope(principal(), 'run-shell', {}, 'corr-43'), /UNSUPPORTED_RUNTIME_OPERATION/);
});
test('tool discovery does not assume command tool name', async () => {
  const client = new RuntimeClient({ endpoint: 'https://runtime.example/mcp', appId: 'terminal-app' });
  await assert.rejects(client.discover(principal()), /RUNTIME_BINDING_UNAVAILABLE/);
});
test('Terminal registers seven stable tools and exposes no local session store', () => {
  const server = createTerminalServer({ verifyToken: async () => principal(), runtime: new RuntimeClient() });
  assert.deepEqual(Object.keys(server._registeredTools), ['terminal_capabilities', 'terminal_session_create', 'terminal_command_submit', 'terminal_output_read', 'terminal_session_cancel', 'terminal_session_terminate', 'terminal_evidence_get']);
});

test('actual MCP transport initializes, discovers and submits canonical envelope with bearer and correlation', { timeout: 15000 }, async (t) => {
  const mark = (name) => process.stderr.write(`${new Date().toISOString()} ${name}\n`);

  const transports = new Map();
  const ownedTransports = new Set();
  const sockets = new Set();
  const calls = [];
  const requestErrors = [];

  let received;
  let sessionCounter = 0;

  const bounded = async (operation, label, timeout = 3000) => {
    let timer;
    try {
      return await Promise.race([
        Promise.resolve().then(operation),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`${label}_TIMEOUT`));
          }, timeout);
        })
      ]);
    } finally {
      clearTimeout(timer);
    }
  };

  mark('FIXTURE_START');

  const http = createServer(async (req, res) => {
    try {
      const id = req.headers['mcp-session-id'];
      let transport = id ? transports.get(id) : null;

      if (!transport && !id && req.method === 'POST') {
        let body = '';

        for await (const chunk of req) {
          body += chunk;
        }

        const message = JSON.parse(body);

        if (!isInitializeRequest(message)) {
          res.writeHead(400).end();
          return;
        }

        mark('INITIALIZE_RECEIVED');

        const upstream = new McpServer({
          name: 'runtime-fixture',
          version: '1'
        });

        upstream.tool(
          'fixture_command',
          'test-only command interface',
          {
            applicationId: z.string(),
            operation: z.enum([
              'health',
              'capabilities',
              'state',
              'execute',
              'verify'
            ]),
            authorityTier: z.enum(['READ', 'OPERATE']),
            traceId: z.string(),
            args: z.object({}).passthrough(),
            skillWeave: z.array(z.string())
          },
          (args) => {
            mark('COMMAND_RECEIVED');
            received = args;

            return {
              content: [{
                type: 'text',
                text: JSON.stringify({
                  state: 'ACCEPTED',
                  traceId: args.traceId
                })
              }]
            };
          }
        );

        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () =>
            `fixture-session-${++sessionCounter}`,

          onsessioninitialized: (sid) => {
            transports.set(sid, transport);
          }
        });

        ownedTransports.add(transport);

        await upstream.connect(transport);

        await transport.handleRequest(
          req,
          res,
          message
        );

        mark('INITIALIZE_RESPONSE_SENT');
        return;
      }

      if (!transport) {
        res.writeHead(404).end();
        return;
      }

      await transport.handleRequest(req, res);

    } catch (error) {
      requestErrors.push(error.message);

      if (!res.headersSent) {
        res.writeHead(500);
      }

      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  http.on('connection', (socket) => {
    sockets.add(socket);

    socket.once('close', () => {
      sockets.delete(socket);
    });
  });

  const cleanup = async () => {
    mark('CLEANUP_BEGIN');

    const cleanupErrors = [];

    for (const transport of ownedTransports) {
      try {
        await bounded(
          () => transport.close(),
          'SERVER_TRANSPORT_CLOSE'
        );
      } catch (error) {
        cleanupErrors.push(error.message);
      }
    }

    transports.clear();
    ownedTransports.clear();

    // Stop accepting new connections before closing
    // any remaining fixture-owned HTTP connections.
    const shutdown = new Promise((resolve, reject) => {
      http.close((error) => {
        if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') {
          reject(error);
        } else {
          resolve();
        }
      });
    });

    http.closeIdleConnections();
    http.closeAllConnections();

    await bounded(
      () => shutdown,
      'HTTP_SERVER_CLOSE'
    );

    await bounded(async () => {
      while (sockets.size !== 0) {
        await new Promise(resolve =>
          setTimeout(resolve, 10)
        );
      }
    }, 'SOCKET_RELEASE');

    assert.equal(http.listening, false);
    assert.equal(sockets.size, 0);
    assert.deepEqual(cleanupErrors, []);

    mark('CLEANUP_COMPLETE');
  };

  t.after(cleanup);

  await bounded(
    () => new Promise((resolve, reject) => {
      http.once('error', reject);
      http.listen(0, '127.0.0.1', resolve);
    }),
    'SERVER_START'
  );

  mark('SERVER_LISTENING');

  const client = new RuntimeClient({
    endpoint: `http://127.0.0.1:${http.address().port}/mcp`,
    appId: 'terminal-app',
    commandToolName: 'fixture_command',

    fetchImpl: (url, init) => {
      calls.push(init);
      return fetch(url, init);
    }
  });

  mark('DISCOVERY_BEGIN');

  const tools = await bounded(
    () => client.discover(principal()),
    'MCP_DISCOVERY',
    5000
  );

  mark('DISCOVERY_COMPLETE');

  assert.equal(tools.commandTool, 'fixture_command');

  mark('COMMAND_BEGIN');

  const output = await bounded(
    () => client.submit(principal(), {
      command: 'bounded',
      requestId: 'corr-99'
    }),
    'MCP_COMMAND',
    5000
  );

  mark('COMMAND_COMPLETE');

  assert.equal(output.traceId, 'corr-99');
  assert.equal(received.operation, 'execute');
  assert.equal(received.authorityTier, 'OPERATE');
  assert.equal(received.args.tenantId, 'tenant1');
  assert.equal(received.args.actorPrincipal, 'user1');
  assert.equal(received.traceId, 'corr-99');

  assert.ok(calls.some(call =>
    new Headers(call.headers).get('authorization') ===
      'Bearer fixture-token'
  ));

  assert.deepEqual(requestErrors, []);

  mark('FIXTURE_ASSERTIONS_COMPLETE');
});
