/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.STANDALONE.SESSION
TAG: LEEWAY.TERMINAL.SESSION.RESTRICTED.V1
WHAT: Manage restricted standalone execution sessions.
WHY: Remove mandatory external execution dependencies.
WHO: Terminal development maintainers.
WHERE: src/standalone-session.mjs.
WHEN: 2026-12-20.
HOW: Principal-bound ownership and native execution.
AUTHORITY: Requires an independently authenticated caller.
LIMITATION: Not an OS-level tenant sandbox.
*/

import { randomUUID } from 'node:crypto';
import { executeNative } from './native-execution.mjs';

const permittedCommands = new Set([
  'node.version',
  'node.help'
]);

export class StandaloneSessionProvider {
  #sessions = new Map();

  #maxSessions = 32;
  #maxPerPrincipal = 4;
  #ttlMs = 15 * 60 * 1000;

  #principalKey(principal) {
    if (
      typeof principal?.subject !== 'string' ||
      !principal.subject ||
      typeof principal?.tenantId !== 'string' ||
      !principal.tenantId ||
      !Array.isArray(principal.scopes) ||
      !principal.scopes.includes('terminal.execute')
    ) {
      throw new Error('AUTHENTICATED_PRINCIPAL_REQUIRED');
    }

    return JSON.stringify([
      principal.tenantId,
      principal.subject
    ]);
  }

  #sweep() {
    const now = Date.now();

    for (const [id, session] of this.#sessions) {
      if (
        session.state !== 'RUNNING' &&
        now >= session.expiresAt
      ) {
        this.#sessions.delete(id);
      }
    }
  }

  #owned(principal, sessionId) {
    this.#sweep();

    const owner = this.#principalKey(principal);
    const session = this.#sessions.get(sessionId);

    if (!session || session.owner !== owner) {
      throw new Error('SESSION_NOT_AVAILABLE');
    }

    return session;
  }

  async discover(principal) {
    this.#principalKey(principal);

    return {
      provider: 'standalone-native-restricted',
      commands: [...permittedCommands],
      externalRuntimeRequired: false,
      deviceBridgeRequired: false,
      authorizationBoundary: 'UPSTREAM_REQUIRED',
      osTenantIsolation: false
    };
  }

  async create(principal, input = {}) {
    this.#sweep();

    const owner = this.#principalKey(principal);

    if (
      typeof input.workId !== 'string' ||
      !input.workId ||
      input.workId.length > 128
    ) {
      throw new Error('VALID_WORK_ID_REQUIRED');
    }

    if (this.#sessions.size >= this.#maxSessions) {
      throw new Error('SESSION_CAPACITY_REACHED');
    }

    let ownedCount = 0;

    for (const session of this.#sessions.values()) {
      if (session.owner === owner) ownedCount++;
    }

    if (ownedCount >= this.#maxPerPrincipal) {
      throw new Error('PRINCIPAL_SESSION_LIMIT');
    }

    const sessionId = randomUUID();

    const session = {
      sessionId,
      owner,
      workId: input.workId,
      state: 'READY',
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + this.#ttlMs,
      result: null
    };

    this.#sessions.set(sessionId, session);

    return {
      sessionId,
      state: session.state,
      createdAt: session.createdAt,
      expiresAt: new Date(session.expiresAt).toISOString()
    };
  }

  async submit(principal, input) {
    const session = this.#owned(
      principal,
      input.sessionId
    );

    if (session.state !== 'READY') {
      throw new Error('SESSION_NOT_READY');
    }

    if (!permittedCommands.has(input.command)) {
      throw new Error('COMMAND_NOT_PERMITTED');
    }

    session.state = 'RUNNING';

    try {
      session.result = await executeNative(input.command);

      session.state =
        session.result.exitCode === 0 &&
        session.result.terminationReason === null
          ? 'COMPLETED'
          : 'FAILED';

      return {
        sessionId: session.sessionId,
        state: session.state,
        exitCode: session.result.exitCode,
        terminationReason: session.result.terminationReason
      };
    } catch (error) {
      session.state = 'FAILED';
      throw error;
    }
  }

  async status(principal, input) {
    const session = this.#owned(
      principal,
      input.sessionId
    );

    return {
      sessionId: session.sessionId,
      state: session.state,
      exitCode: session.result?.exitCode ?? null,
      startedAt: session.result?.startedAt ?? null,
      endedAt: session.result?.endedAt ?? null
    };
  }

  async read(principal, input) {
    const session = this.#owned(
      principal,
      input.sessionId
    );

    const stdoutOffset = input.stdoutOffset ?? 0;
    const stderrOffset = input.stderrOffset ?? 0;
    const maxBytes = input.maxBytes ?? 16384;

    if (
      !Number.isSafeInteger(stdoutOffset) ||
      stdoutOffset < 0 ||
      !Number.isSafeInteger(stderrOffset) ||
      stderrOffset < 0 ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1 ||
      maxBytes > 65536
    ) {
      throw new Error('INVALID_OUTPUT_RANGE');
    }

    const stdout = Buffer.from(
      session.result?.stdout ?? '',
      'utf8'
    );

    const stderr = Buffer.from(
      session.result?.stderr ?? '',
      'utf8'
    );

    const outStart = Math.min(stdoutOffset, stdout.length);
    const errStart = Math.min(stderrOffset, stderr.length);

    const out = stdout.subarray(
      outStart,
      outStart + maxBytes
    );

    const err = stderr.subarray(
      errStart,
      errStart + maxBytes - out.length
    );

    return {
      sessionId: session.sessionId,
      state: session.state,
      encoding: 'base64',
      stdout: out.toString('base64'),
      stderr: err.toString('base64'),
      stdoutOffset: outStart + out.length,
      stderrOffset: errStart + err.length,
      stdoutTotalBytes: stdout.length,
      stderrTotalBytes: stderr.length,
      exitCode: session.result?.exitCode ?? null
    };
  }

  async terminate(principal, input) {
    const session = this.#owned(
      principal,
      input.sessionId
    );

    if (session.state === 'RUNNING') {
      throw new Error('RUNNING_PROCESS_TERMINATION_UNSUPPORTED');
    }

    this.#sessions.delete(session.sessionId);

    return {
      sessionId: session.sessionId,
      state: 'TERMINATED'
    };
  }

  async cancel(principal, input) {
    return this.terminate(principal, input);
  }

  async continue(principal, input) {
    this.#owned(principal, input.sessionId);
    throw new Error('SESSION_CONTINUATION_UNSUPPORTED');
  }

  async evidence(principal, input) {
    const session = this.#owned(
      principal,
      input.sessionId
    );

    if (!session.result) {
      throw new Error('EXECUTION_EVIDENCE_UNAVAILABLE');
    }

    return {
      evidenceType: 'LOCAL_PROCESS_MEASUREMENT',
      authorityReceipt: null,
      independentVerification: false,
      sessionId: session.sessionId,
      command: session.result.command,
      pid: session.result.pid,
      exitCode: session.result.exitCode,
      startedAt: session.result.startedAt,
      endedAt: session.result.endedAt,
      stdoutBytes: session.result.stdoutBytes,
      stderrBytes: session.result.stderrBytes,
      stdoutSha256: session.result.stdoutSha256,
      stderrSha256: session.result.stderrSha256
    };
  }
}
