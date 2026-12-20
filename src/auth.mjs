/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.IDENTITY.ADAPTER
TAG: LEEWAY.TERMINAL.ZITADEL.JWT.V1
5WH: WHAT = Validate bearer access tokens and Creator-gated permissions. WHY = Keep connectivity separate from execution authority. WHO = Terminal boundary. WHERE = src/auth.mjs. WHEN = 2026-12-20. HOW = Verify signature, issuer, audience, expiry, tenant and scopes using configured OIDC JWKS. LICENSE = MIT (pending owner confirmation).
*/
import { createRemoteJWKSet, jwtVerify } from 'jose';

export class AuthorizationError extends Error {
  constructor(code = 'UNAUTHORIZED') { super(code); this.code = code; }
}

export function principalFromVerifiedPayload(payload, requiredScope = 'terminal.execute') {
  const tenantId = payload?.['urn:zitadel:iam:user:resourceowner:id'];
  const scopes = new Set(Array.isArray(payload?.scope) ? payload.scope : String(payload?.scope ?? '').split(' ').filter(Boolean));
  if (!payload?.sub || !tenantId) throw new AuthorizationError('PRINCIPAL_OR_TENANT_MISSING');
  if (!scopes.has(requiredScope)) throw new AuthorizationError('EXECUTION_SCOPE_REQUIRED');
  return Object.freeze({ subject: payload.sub, tenantId: String(tenantId), scopes: [...scopes] });
}

export function createTokenVerifier({ issuer, audience, jwksUrl, requiredScope = 'terminal.execute' }) {
  if (!issuer || !audience || !jwksUrl) return async () => { throw new AuthorizationError('IDENTITY_BINDING_UNAVAILABLE'); };
  const jwks = createRemoteJWKSet(new URL(jwksUrl));
  return async (authorization) => {
    if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) throw new AuthorizationError();
    let payload;
    try { ({ payload } = await jwtVerify(authorization.slice(7), jwks, { issuer, audience, algorithms: ['RS256', 'ES256'] })); }
    catch { throw new AuthorizationError('INVALID_ACCESS_TOKEN'); }
    return principalFromVerifiedPayload(payload, requiredScope);
  };
}

export function bearerFromHeaders(headers = {}) {
  return headers.authorization ?? headers.Authorization ?? null;
}
