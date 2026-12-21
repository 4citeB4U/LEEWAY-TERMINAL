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

export function requireResourceAudience(payload, resourceAudience) {
  if (typeof resourceAudience !== 'string' || !resourceAudience) {
    throw new AuthorizationError('RESOURCE_BINDING_UNAVAILABLE');
  }

  const audiences = typeof payload?.aud === 'string'
    ? [payload.aud]
    : Array.isArray(payload?.aud)
      ? payload.aud
      : [];

  if (!audiences.includes(resourceAudience)) {
    throw new AuthorizationError('RESOURCE_AUDIENCE_REQUIRED');
  }
}

export function createTokenVerifier({
  issuer,
  audience,
  jwksUrl,
  projectId = process.env.ZITADEL_PROJECT_ID,
  requiredScope = 'terminal.execute',
  resourceAudience
}) {
  if (!issuer || !audience || !jwksUrl || !projectId) {
    return async () => {
      throw new AuthorizationError(
        'IDENTITY_BINDING_UNAVAILABLE'
      );
    };
  }

  if (!resourceAudience) {
    return async () => {
      throw new AuthorizationError('RESOURCE_BINDING_UNAVAILABLE');
    };
  }

  if (resourceAudience === audience) {
    throw new AuthorizationError('DISTINCT_RESOURCE_BINDING_REQUIRED');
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

    requireResourceAudience(payload, resourceAudience);

    /* D061_LIVE_ACCESS_TOKEN_GATE */
    const principal = principalFromVerifiedPayload(
      payload,
      requiredScope,
      projectId
    );

    try {
      const discoveryResponse = await fetch(
        new URL('/.well-known/openid-configuration', issuer),
        {
          redirect: 'error',
          signal: AbortSignal.timeout(10000)
        }
      );

      if (!discoveryResponse.ok) {
        throw new Error('OIDC_DISCOVERY_FAILED');
      }

      const discovery = await discoveryResponse.json();

      if (discovery.issuer !== issuer) {
        throw new Error('OIDC_ISSUER_MISMATCH');
      }

      const userInfoUrl = new URL(
        discovery.userinfo_endpoint
      );

      if (
        userInfoUrl.protocol !== 'https:' ||
        userInfoUrl.origin !== issuerUrl.origin ||
        userInfoUrl.username ||
        userInfoUrl.password
      ) {
        throw new Error('UNTRUSTED_USERINFO_ENDPOINT');
      }

      const response = await fetch(userInfoUrl, {
        method: 'GET',
        headers: {
          Authorization: authorization,
          Accept: 'application/json'
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) {
        throw new Error('ACCESS_TOKEN_REJECTED');
      }

      const userInfo = await response.json();

      if (
        typeof userInfo.sub !== 'string' ||
        userInfo.sub !== principal.subject
      ) {
        throw new Error('ACCESS_TOKEN_SUBJECT_MISMATCH');
      }

      if (
        typeof payload.exp !== 'number' ||
        payload.exp <= Math.floor(Date.now() / 1000)
      ) {
        throw new Error('ACCESS_TOKEN_EXPIRED');
      }
    } catch {
      throw new AuthorizationError(
        'INVALID_ACCESS_TOKEN'
      );
    }

    return principal;
  };
}

export function bearerFromHeaders(headers = {}) {
  return headers.authorization ??
    headers.Authorization ??
    null;
}
