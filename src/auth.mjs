/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.IDENTITY.ADAPTER
TAG: LEEWAY.TERMINAL.ZITADEL.JWT.V2
5WH: WHAT = Validate project-bound execution authorization.
WHY = Preserve standalone Terminal identity security.
WHO = Terminal authorization boundary.
WHERE = src/auth.mjs.
WHEN = D061 Stage 04.6.6.
HOW = Signed JWT, exact issuer and audience, expiry,
tenant identity and project-specific role validation.
LICENSE = MIT (pending owner confirmation).
*/

import { createRemoteJWKSet, jwtVerify } from 'jose';

export class AuthorizationError extends Error {
  constructor(code = 'UNAUTHORIZED') {
    super(code);
    this.code = code;
  }
}

export function principalFromVerifiedPayload(
  payload,
  requiredScope = 'terminal.execute',
  projectId
) {
  const tenantId =
    payload?.['urn:zitadel:iam:user:resourceowner:id'];

  if (
    typeof payload?.sub !== 'string' ||
    !payload.sub ||
    typeof tenantId !== 'string' ||
    !tenantId
  ) {
    throw new AuthorizationError(
      'PRINCIPAL_OR_TENANT_MISSING'
    );
  }

  if (!projectId) {
    throw new AuthorizationError(
      'PROJECT_BINDING_UNAVAILABLE'
    );
  }

  const scopes = new Set(
    Array.isArray(payload.scope)
      ? payload.scope.filter(v => typeof v === 'string')
      : String(payload.scope ?? '')
          .split(' ')
          .filter(Boolean)
  );

  const claim =
    `urn:zitadel:iam:org:project:${projectId}:roles`;

  const roles = payload[claim];

  const roleBinding =
    roles &&
    typeof roles === 'object' &&
    !Array.isArray(roles) &&
    Object.hasOwn(roles, requiredScope)
      ? roles[requiredScope]
      : null;

  const authorized =
    roleBinding &&
    typeof roleBinding === 'object' &&
    !Array.isArray(roleBinding) &&
    Object.hasOwn(roleBinding, tenantId);

  if (!authorized) {
    throw new AuthorizationError(
      'PROJECT_EXECUTION_ROLE_REQUIRED'
    );
  }

  scopes.add(requiredScope);

  return Object.freeze({
    subject: payload.sub,
    tenantId,
    scopes: Object.freeze([...scopes])
  });
}

export function createTokenVerifier({
  issuer,
  audience,
  jwksUrl,
  projectId = process.env.ZITADEL_PROJECT_ID,
  requiredScope = 'terminal.execute'
}) {
  if (!issuer || !audience || !jwksUrl || !projectId) {
    return async () => {
      throw new AuthorizationError(
        'IDENTITY_BINDING_UNAVAILABLE'
      );
    };
  }

  const keyUrl = new URL(jwksUrl);
  const issuerUrl = new URL(issuer);

  if (
    keyUrl.protocol !== 'https:' ||
    issuerUrl.protocol !== 'https:' ||
    keyUrl.origin !== issuerUrl.origin
  ) {
    throw new AuthorizationError(
      'UNTRUSTED_IDENTITY_ENDPOINT'
    );
  }

  const jwks = createRemoteJWKSet(keyUrl);

  return async authorization => {
    if (
      typeof authorization !== 'string' ||
      !authorization.startsWith('Bearer ')
    ) {
      throw new AuthorizationError();
    }

    let payload;

    try {
      ({ payload } = await jwtVerify(
        authorization.slice(7),
        jwks,
        {
          issuer,
          audience,
          algorithms: ['RS256', 'ES256'],
          requiredClaims: ['exp', 'sub', 'iss', 'aud']
        }
      ));
    } catch {
      throw new AuthorizationError(
        'INVALID_ACCESS_TOKEN'
      );
    }

    return principalFromVerifiedPayload(
      payload,
      requiredScope,
      projectId
    );
  };
}

export function bearerFromHeaders(headers = {}) {
  return headers.authorization ??
    headers.Authorization ??
    null;
}
