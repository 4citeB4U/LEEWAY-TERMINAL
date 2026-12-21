/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.RESOURCE.TEST
TAG: LEEWAY.D061.RESOURCE.REGRESSION.V1
WHAT: Verify exact resource audience policy.
WHY: Prevent cross-resource authorization.
WHO: Terminal engineering.
HOW: Deterministic policy unit tests.
*/

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  principalFromVerifiedPayload,
  requireResourceAudience
} from '../src/auth.mjs';

const resource = 'urn:leeway:terminal:qualification';

test('exact resource audience accepted', () => {
  assert.doesNotThrow(() =>
    requireResourceAudience({ aud: resource }, resource));
});

test('multiple audiences preserve exact resource match', () => {
  assert.doesNotThrow(() =>
    requireResourceAudience({ aud: ['project', resource] }, resource));
});

test('ZITADEL resource project ID is a valid resource audience', () => {
  const projectId = '404980627817914549';
  assert.doesNotThrow(() =>
    requireResourceAudience({ aud: projectId }, projectId));
});

test('resource audience alone cannot replace the project role', () => {
  const projectId = '404980627817914549';
  assert.throws(
    () => principalFromVerifiedPayload({
      sub: 'agent-lee',
      'urn:zitadel:iam:user:resourceowner:id': '397621082842019055',
      aud: projectId
    }, 'terminal.execute', projectId),
    { code: 'PROJECT_EXECUTION_ROLE_REQUIRED' }
  );
});

test('resource role is bound to the matching tenant', () => {
  const projectId = '404980627817914549';
  const tenantId = '397621082842019055';
  const claim = `urn:zitadel:iam:org:project:${projectId}:roles`;

  assert.doesNotThrow(() => principalFromVerifiedPayload({
    sub: 'agent-lee',
    'urn:zitadel:iam:user:resourceowner:id': tenantId,
    [claim]: { 'terminal.execute': { [tenantId]: 'leeway.local' } }
  }, 'terminal.execute', projectId));

  assert.throws(() => principalFromVerifiedPayload({
    sub: 'agent-lee',
    'urn:zitadel:iam:user:resourceowner:id': tenantId,
    [claim]: { 'terminal.execute': { 'another-tenant': 'leeway.local' } }
  }, 'terminal.execute', projectId), {
    code: 'PROJECT_EXECUTION_ROLE_REQUIRED'
  });
});

test('project-only audience rejected', () => {
  assert.throws(() =>
    requireResourceAudience({ aud: 'project' }, resource),
    { code: 'RESOURCE_AUDIENCE_REQUIRED' });
});

test('other resource rejected', () => {
  assert.throws(() =>
    requireResourceAudience({ aud: 'urn:leeway:veritas' }, resource),
    { code: 'RESOURCE_AUDIENCE_REQUIRED' });
});

test('partial audience match rejected', () => {
  assert.throws(() =>
    requireResourceAudience({ aud: resource + ':other' }, resource),
    { code: 'RESOURCE_AUDIENCE_REQUIRED' });
});

test('missing audience rejected', () => {
  assert.throws(() =>
    requireResourceAudience({}, resource),
    { code: 'RESOURCE_AUDIENCE_REQUIRED' });
});

test('missing resource configuration rejected', () => {
  assert.throws(() =>
    requireResourceAudience({ aud: resource }, undefined),
    { code: 'RESOURCE_BINDING_UNAVAILABLE' });
});

test('malformed audience rejected', () => {
  assert.throws(() =>
    requireResourceAudience({ aud: { value: resource } }, resource),
    { code: 'RESOURCE_AUDIENCE_REQUIRED' });
});
