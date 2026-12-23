import assert from 'node:assert/strict';
import test from 'node:test';
import { Workspace } from '../docs/core.mjs';

function authorizedAdapter(overrides = {}) {
  const state = {
    state: 'AUTHORIZED_SESSION_AVAILABLE',
    authenticated: true,
    mcpInitialized: true,
    authorizedSessionAvailable: true,
    cancellationAvailable: false
  };
  const sessions = new Set(['1']);
  const calls = [];

  return {
    accessToken: 'must-never-be-exported',
    calls,
    async getConnectionState() {
      return state;
    },
    hasAuthorizedSession(tabId) {
      return sessions.has(tabId);
    },
    async execute(request, onChunk) {
      calls.push(request);
      onChunk(request.command === 'node.help'
        ? 'Commands: node.version, node.help\n'
        : 'v22.0.0\n');
      return { exitCode: 0 };
    },
    ...overrides
  };
}

test('Run is unavailable until authentication, MCP and tab-session checks pass', async () => {
  const workspace = new Workspace();
  const tabId = workspace.active;

  assert.equal(workspace.connectionState, 'DISCONNECTED');
  assert.equal(workspace.canRun(tabId, 'node.version'), false);

  await assert.rejects(
    workspace.run(tabId, 'node.version'),
    /No authenticated execution adapter/
  );
  await assert.rejects(
    workspace.attach({ execute() {}, cancel() {} }),
    /Verified connection-state adapter required/
  );
  assert.equal(workspace.connectionState, 'CONNECTION_FAILED');

  const adapter = authorizedAdapter({
    async getConnectionState() {
      return {
        state: 'AUTHORIZED_SESSION_AVAILABLE',
        authenticated: true,
        mcpInitialized: true,
        authorizedSessionAvailable: true,
        cancellationAvailable: false
      };
    },
    hasAuthorizedSession() {
      return false;
    }
  });
  await workspace.attach(adapter);
  assert.equal(workspace.connectionState, 'MCP_INITIALIZED');
  assert.equal(workspace.canRun(tabId, 'node.version'), false);
});

test('Run accepts only the native allowlist and passes UI tab identity to the host adapter', async () => {
  const workspace = new Workspace();
  const adapter = authorizedAdapter();
  const tabId = workspace.active;
  await workspace.attach(adapter);

  assert.equal(workspace.connectionState, 'AUTHORIZED_SESSION_AVAILABLE');
  assert.equal(workspace.canRun(tabId, 'node.version'), true);
  assert.equal(workspace.canRun(tabId, 'node.help'), true);
  assert.equal(workspace.canRun(tabId, 'bash -c whoami'), false);
  await assert.rejects(
    workspace.run(tabId, 'bash -c whoami'),
    /Only the documented/
  );

  const result = await workspace.run(tabId, 'node.version');
  assert.equal(result.exitCode, 0);
  const helpResult = await workspace.run(tabId, 'node.help');
  assert.equal(helpResult.exitCode, 0);
  assert.deepEqual(adapter.calls, [{
    tabId,
    shell: 'PowerShell',
    command: 'node.version'
  }, {
    tabId,
    shell: 'PowerShell',
    command: 'node.help'
  }]);
  assert.match(workspace.tab.output, /v22\.0\.0/);
  assert.match(workspace.tab.output, /Commands: node\.version, node\.help/);
});

test('workspace profiles are labels and cancellation is not inferred', async () => {
  const workspace = new Workspace();
  const adapter = authorizedAdapter();
  await workspace.attach(adapter);

  assert.equal(workspace.canCancel(workspace.active), false);
  await assert.rejects(
    workspace.cancel(workspace.active),
    /Cancellation is not available/
  );
  assert.equal(workspace.tab.shell, 'PowerShell');
  assert.deepEqual(
    [...workspace.tabs.values()].map(tab => tab.shell),
    ['PowerShell']
  );
});

test('cancellation is available only when the adapter advertises and supports it', async () => {
  const workspace = new Workspace();
  let markStarted;
  let finishExecution;
  const started = new Promise(resolve => {
    markStarted = resolve;
  });
  const cancellations = [];
  const adapter = authorizedAdapter({
    async getConnectionState() {
      return {
        state: 'AUTHORIZED_SESSION_AVAILABLE',
        authenticated: true,
        mcpInitialized: true,
        authorizedSessionAvailable: true,
        cancellationAvailable: true
      };
    },
    async execute() {
      return new Promise(resolve => {
        finishExecution = resolve;
        markStarted();
      });
    },
    async cancel(request) {
      cancellations.push(request);
      finishExecution({ exitCode: 130 });
      return { cancelled: true };
    }
  });
  const tabId = workspace.active;
  await workspace.attach(adapter);

  const running = workspace.run(tabId, 'node.version');
  await started;
  assert.equal(workspace.canCancel(tabId), true);
  assert.deepEqual(await workspace.cancel(tabId), { cancelled: true });
  assert.deepEqual(await running, { exitCode: 130 });
  assert.deepEqual(cancellations, [{ tabId }]);
});

test('authorization expiration disables execution and is surfaced', async () => {
  const workspace = new Workspace();
  const error = Object.assign(new Error('token expired'), {
    code: 'ACCESS_TOKEN_EXPIRED'
  });
  const adapter = authorizedAdapter({
    async getConnectionState() {
      throw error;
    }
  });

  await assert.rejects(workspace.attach(adapter), /token expired/);
  assert.equal(workspace.connectionState, 'AUTHORIZATION_EXPIRED');
  assert.equal(workspace.canRun(workspace.active, 'node.version'), false);
});

test('handoff snapshot excludes adapter credentials and session internals', async () => {
  const workspace = new Workspace();
  await workspace.attach(authorizedAdapter());
  const exported = JSON.stringify(workspace.snapshot());

  assert.doesNotMatch(exported, /must-never-be-exported/);
  assert.doesNotMatch(exported, /sessionId/);
  assert.match(exported, /connectionState/);
});
