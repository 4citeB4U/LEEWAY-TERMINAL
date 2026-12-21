/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.IDENTITY.QUALIFICATION
TAG: LEEWAY.TERMINAL.LIVE.IDENTITY.TEST
WHAT: Qualify genuine issuer authorization.
WHY: Prevent synthetic production qualification.
WHO: Terminal maintainers.
WHERE: tests/d061-live-identity.test.mjs.
WHEN: D061 Stage 04.6.10.9.
HOW: Real issuer credentials and production verifier.
LICENSE: MIT (pending owner confirmation).
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import { createTokenVerifier } from '../src/auth.mjs';

const issuer =
  'https://leeway-mcp-d3xoxh.us1.zitadel.cloud';

const projectId = '397622361785898800';

test('genuine Zitadel authorization boundary', async () => {
  const accessToken =
    process.env.LEEWAY_TERMINAL_ACCESS_TOKEN;

  const idToken =
    process.env.LEEWAY_TERMINAL_ID_TOKEN;

  assert.ok(
    accessToken,
    'GENUINE_ACCESS_TOKEN_REQUIRED'
  );

  assert.ok(
    idToken,
    'GENUINE_ID_TOKEN_REQUIRED'
  );

  assert.notEqual(accessToken, idToken);

  const response = await fetch(
    `${issuer}/.well-known/openid-configuration`,
    {
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    }
  );

  assert.equal(response.status, 200);

  const discovery = await response.json();

  assert.equal(discovery.issuer, issuer);

  const verify = createTokenVerifier({
    issuer,
    audience: projectId,
    projectId,
    jwksUrl: discovery.jwks_uri,
    requiredScope: 'terminal.execute'
  });

  const principal = await verify(
    `Bearer ${accessToken}`
  );

  assert.ok(principal.subject);
  assert.ok(principal.tenantId);

  assert.ok(
    principal.scopes.includes('terminal.execute')
  );

  await assert.rejects(
    () => verify(`Bearer ${idToken}`)
  );

  await assert.rejects(
    () => verify(undefined)
  );

  console.log(
    'GENUINE_ACCESS_TOKEN_ACCEPTANCE=PASS'
  );

  console.log(
    'ID_TOKEN_REJECTION=PASS'
  );

  console.log(
    'MISSING_CREDENTIAL_REJECTION=PASS'
  );
});