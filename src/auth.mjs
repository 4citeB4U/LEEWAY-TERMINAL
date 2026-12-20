/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.IDENTITY.ADAPTER
TAG: LEEWAY.TERMINAL.ZITADEL.JWT.V1
5WH: WHAT = Validate bearer access tokens and Creator-gated permissions. WHY = Keep connectivity separate from execution authority. WHO = Terminal boundary. WHERE = src/auth.mjs. WHEN = 2026-12-20. HOW = Verify signature, issuer, audience, expiry, tenant and scopes using configured OIDC JWKS. LICENSE = MIT (pending owner confirmation).
*/
import { createRemoteJWKSet, jwtVerify } from 'jose';

export class AuthorizationError extends Error {
  constructor(code = 'UNAUTHORIZED') { super(code); this.code = code; }
}

// Zitadel's resource-owner organization is the only accepted tenant claim.
export function principalFromVerifiedPayload(payload) {
  const tenantId = payload?.['urn:zitadel:iam:user:resourceowner:id'];
  if (typeof payload?.sub !== 'string' || !payload.sub || typeof tenantId !== 'string' || !tenantId) {
    throw new AuthorizationError('PRINCIPAL_OR_TENANT_MISSING');
  }
  const scopes = Array.isArray(payload.scope) ? payload.scope.filter(s => typeof s === 'string') :
    String(payload.scope ?? '').split(' ').filter(Boolean);
  return Object.freeze({ subject: payload.sub, tenantId, scopes: [...new Set(scopes)], audience: payload.aud });
}

export function createTokenVerifier({ issuer, audience, jwksUrl, allowInsecureLoopback = false } = {}) {
  const unavailable = async () => { throw new AuthorizationError('IDENTITY_BINDING_UNAVAILABLE'); };
  if (!issuer || !audience || !jwksUrl) return unavailable;
  let jwks;
  try {
    const authority = new URL(issuer);
    const keys = new URL(jwksUrl);
    const secure = url => url.protocol === 'https:' ||
      (allowInsecureLoopback && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
    if (!secure(authority) || !secure(keys) || authority.username || authority.password ||
        keys.username || keys.password || !String(audience).trim()) return unavailable;
    jwks = createRemoteJWKSet(keys);
  } catch { return unavailable; }
  return async (authorization) => {
    if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) throw new AuthorizationError();
    let payload;
    try { ({ payload } = await jwtVerify(authorization.slice(7), jwks, { issuer, audience, algorithms: ['RS256', 'ES256'], requiredClaims: ['exp', 'sub'] })); }
    catch { throw new AuthorizationError('INVALID_ACCESS_TOKEN'); }
    return principalFromVerifiedPayload(payload);
  };
}

export function bearerFromHeaders(headers = {}) {
  return headers.authorization ?? headers.Authorization ?? null;
}
