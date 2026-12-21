/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.REAL.EXECUTION.TEST
TAG: LEEWAY.D061.NATIVE.REAL.TEST.V1
WHAT: Verify actual operating-system child processes.
WHY: Qualify measured execution without synthetic providers.
WHO: Terminal development maintainers.
WHERE: tests/d061-native-real.test.mjs.
WHEN: 2026-12-20.
HOW: Real Node executable and actual process output.
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { executeNative } from '../src/native-execution.mjs';

test('native Node version matches independent OS execution', async () => {
  const actual = await executeNative('node.version');

  const reference = execFileSync(
    process.execPath,
    ['--version'],
    { encoding: 'utf8', shell: false }
  );

  assert.equal(actual.exitCode, 0);
  assert.equal(actual.terminationReason, null);
  assert.ok(Number.isInteger(actual.pid));
  assert.equal(actual.stdout.trim(), reference.trim());
  assert.equal(actual.stdout.trim(), process.version);

  assert.equal(
    actual.stdoutSha256,
    createHash('sha256').update(actual.stdout).digest('hex')
  );

  console.log('REAL_EXECUTION=' + JSON.stringify(actual));
});

test('native Node help produces actual bounded process output', async () => {
  const actual = await executeNative('node.help');

  assert.equal(actual.exitCode, 0);
  assert.equal(actual.terminationReason, null);
  assert.ok(actual.stdoutBytes > 0);
  assert.ok(actual.stdoutBytes + actual.stderrBytes <= 65536);
  assert.match(actual.stdout, /Usage:/);

  console.log('REAL_HELP_EXECUTION=' + JSON.stringify({
    pid: actual.pid,
    exitCode: actual.exitCode,
    stdoutBytes: actual.stdoutBytes,
    stdoutSha256: actual.stdoutSha256,
    stderrBytes: actual.stderrBytes,
    stderrSha256: actual.stderrSha256,
    startedAt: actual.startedAt,
    endedAt: actual.endedAt
  }));
});

test('actual provider rejects unauthorized command names', async () => {
  await assert.rejects(
    executeNative('node.eval'),
    /COMMAND_NOT_PERMITTED/
  );
});
