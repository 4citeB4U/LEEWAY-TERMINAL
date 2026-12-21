/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.NATIVE.EXECUTION
TAG: LEEWAY.TERMINAL.NATIVE.RESTRICTED.V1
WHAT: Execute restricted native commands.
WHY: Establish an independent execution foundation.
WHO: Terminal development maintainers.
WHERE: src/native-execution.mjs.
WHEN: 2026-12-20.
HOW: Fixed executable, fixed arguments, bounded process.
AUTHORITY: Not a public execution authorization boundary.
*/

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const commands = Object.freeze({
  'node.version': Object.freeze(['--version']),
  'node.help': Object.freeze(['--help'])
});

const digest = value =>
  createHash('sha256').update(value).digest('hex');

export async function executeNative(command) {
  if (!Object.hasOwn(commands, command)) {
    throw new Error('COMMAND_NOT_PERMITTED');
  }

  const cwd = await mkdtemp(join(tmpdir(), 'terminal-native-'));
  const startedAt = new Date().toISOString();

  try {
    return await new Promise((resolve, reject) => {
      const stdout = [];
      const stderr = [];

      const maxBytes = 65536;
      let bytes = 0;
      let terminationReason = null;

      const env = {};

      if (process.platform === 'win32' && process.env.SystemRoot) {
        env.SystemRoot = process.env.SystemRoot;
      }

      const child = spawn(process.execPath, commands[command], {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      const timer = setTimeout(() => {
        terminationReason ??= 'TIMEOUT';
        child.kill('SIGKILL');
      }, 5000);

      function collect(target, chunk) {
        const remaining = Math.max(0, maxBytes - bytes);
        const accepted = chunk.subarray(0, remaining);

        if (accepted.length) {
          target.push(accepted);
          bytes += accepted.length;
        }

        if (chunk.length > remaining) {
          terminationReason ??= 'OUTPUT_LIMIT';
          child.kill('SIGKILL');
        }
      }

      child.stdout.on('data', chunk => collect(stdout, chunk));
      child.stderr.on('data', chunk => collect(stderr, chunk));

      child.once('error', error => {
        clearTimeout(timer);
        reject(error);
      });

      child.once('close', (exitCode, signal) => {
        clearTimeout(timer);

        const out = Buffer.concat(stdout);
        const err = Buffer.concat(stderr);

        resolve({
          command,
          executable: process.execPath,
          pid: child.pid,
          platform: process.platform,
          architecture: process.arch,
          startedAt,
          endedAt: new Date().toISOString(),
          exitCode,
          signal,
          terminationReason,
          stdout: out.toString('utf8'),
          stderr: err.toString('utf8'),
          stdoutBytes: out.length,
          stderrBytes: err.length,
          stdoutSha256: digest(out),
          stderrSha256: digest(err)
        });
      });
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
