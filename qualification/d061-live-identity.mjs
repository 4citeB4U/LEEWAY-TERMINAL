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

const issuer = process.env.ZITADEL_ISSUER;
const audience = process.env.ZITADEL_AUDIENCE;
const projectId = process.env.ZITADEL_PROJECT_ID;
const resourceAudience = process.env.TERMINAL_RESOURCE_AUDIENCE;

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

  assert.ok(issuer, 'ZITADEL_ISSUER_REQUIRED');
  assert.ok(audience, 'ZITADEL_AUDIENCE_REQUIRED');
  assert.ok(projectId, 'ZITADEL_PROJECT_ID_REQUIRED');
  assert.ok(resourceAudience, 'TERMINAL_RESOURCE_AUDIENCE_REQUIRED');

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
    audience,
    projectId,
    jwksUrl: discovery.jwks_uri,
    requiredScope: 'terminal.execute',
    resourceAudience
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
