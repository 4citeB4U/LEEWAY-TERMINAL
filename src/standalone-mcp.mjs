/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.STANDALONE.MCP
TAG: LEEWAY.D061.STANDALONE.TRANSPORT.V1
WHAT: Authenticated standalone Terminal MCP.
WHY: Independent native execution transport.
WHO: Authorized Terminal clients.
WHERE: src/standalone-mcp.mjs.
WHEN: D061 Stage 04.6.7.
HOW: Zitadel JWT, bounded native commands,
principal-owned sessions and Streamable HTTP.
LICENSE: MIT pending owner confirmation.
*/

import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  StreamableHTTPServerTransport
} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  isInitializeRequest
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import {
  createTokenVerifier,
  bearerFromHeaders
} from './auth.mjs';

import {
  StandaloneSessionProvider
} from './standalone-session.mjs';

const COMMANDS = ['node.version', 'node.help'];
const CORS_METHODS = new Set(['GET', 'POST', 'DELETE']);
const CORS_HEADERS = new Set([
  'authorization',
  'content-type',
  'last-event-id',
  'mcp-protocol-version',
  'mcp-session-id'
]);

function parseBrowserOrigins(value) {
  const entries = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  const origins = new Set();

  for (const entry of entries) {
    const candidate = String(entry).trim();
    if (!candidate) continue;

    let origin;
    try {
      origin = new URL(candidate);
    } catch {
      throw new Error('INVALID_BROWSER_ORIGIN');
    }

    if (
      origin.protocol !== 'https:' ||
      origin.origin !== candidate ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    ) {
      throw new Error('INVALID_BROWSER_ORIGIN');
    }

    origins.add(origin.origin);
  }

  return origins;
}

function applyBrowserCors(req, res, origins) {
  const requestOrigin = req.headers.origin;

  if (!requestOrigin || !origins.has(requestOrigin)) {
    return false;
  }

  res.setHeader('access-control-allow-origin', requestOrigin);
  res.setHeader(
    'vary',
    'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'
  );

  if (req.method === 'OPTIONS') {
    const method = req.headers['access-control-request-method']
      ?.toUpperCase();
    const headers = String(
      req.headers['access-control-request-headers'] ?? ''
    )
      .split(',')
      .map(header => header.trim().toLowerCase())
      .filter(Boolean);

    if (
      !CORS_METHODS.has(method) ||
      headers.some(header => !CORS_HEADERS.has(header))
    ) {
      return false;
    }

    res.setHeader(
      'access-control-allow-methods',
      [...CORS_METHODS].join(', ')
    );
    res.setHeader(
      'access-control-allow-headers',
      [...CORS_HEADERS].join(', ')
    );
    res.setHeader('access-control-max-age', '600');
    return true;
  }

  res.setHeader(
    'access-control-expose-headers',
    'Mcp-Session-Id, Mcp-Protocol-Version, WWW-Authenticate'
  );
  return true;
}

function json(res, status, body, headers = {}) {
  if (res.headersSent) return;
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    ...headers
  });
  res.end(JSON.stringify(body));
}

function samePrincipal(a, b) {
  return a.subject === b.subject &&
    a.tenantId === b.tenantId;
}

export function createStandaloneHttpService({
  issuer = process.env.ZITADEL_ISSUER,
  audience = process.env.ZITADEL_AUDIENCE,
  projectId = process.env.ZITADEL_PROJECT_ID,
  jwksUrl = process.env.ZITADEL_JWKS_URL,
  resourceUrl = process.env.TERMINAL_PUBLIC_URL,
  resourceAudience = process.env.TERMINAL_RESOURCE_AUDIENCE,
  browserOrigins = process.env.TERMINAL_BROWSER_ORIGINS,
  openaiVerificationToken = process.env.OPENAI_APP_VERIFICATION_TOKEN
} = {}) {

  const allowedBrowserOrigins = parseBrowserOrigins(browserOrigins);
  const verify = createTokenVerifier({
    issuer, audience, projectId, jwksUrl, resourceAudience
  });

  const provider = new StandaloneSessionProvider();
  const transports = new Map();

  const configured = Boolean(
    issuer && audience && projectId && jwksUrl &&
    resourceAudience && resourceAudience !== audience
  );

  let resource;
  let metadataUrl;

  if (resourceUrl) {
    resource = new URL(resourceUrl);

    if (
      resource.protocol !== 'https:' ||
      resource.pathname !== '/mcp' ||
      resource.search ||
      resource.hash ||
      resource.username ||
      resource.password
    ) {
      throw new Error('INVALID_PUBLIC_RESOURCE_URL');
    }

    metadataUrl = new URL(
      '/.well-known/oauth-protected-resource/mcp',
      resource.origin
    ).href;
  }

  function createMcp(owner) {
    const mcp = new McpServer({
      name: 'leeway-standalone-terminal',
      version: '0.2.0'
    });

    function tool(name, description, schema, operation) {
      const annotationByTool = {
        terminal_capabilities: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        terminal_session_create: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
        terminal_command_submit: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
        terminal_session_status: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        terminal_output_read: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        terminal_session_terminate: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
        terminal_evidence_get: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
      };

      const annotations = annotationByTool[name];
      if (!annotations) {
        throw new Error(`MISSING_TOOL_ANNOTATION:${name}`);
      }

      mcp.registerTool(
        name,
        { description, inputSchema: schema, annotations },
        async (args, extra) => {
          try {
            const principal = await verify(
              bearerFromHeaders(extra?.requestInfo?.headers)
            );

            if (!samePrincipal(owner, principal)) {
              throw new Error('SESSION_OWNER_MISMATCH');
            }

            const result = await operation(principal, args);

            return {
              content: [{
                type: 'text',
                text: JSON.stringify(result)
              }]
            };
          } catch {
            return {
              isError: true,
              content: [{
                type: 'text',
                text: JSON.stringify({
                  error: 'OPERATION_DENIED_OR_FAILED'
                })
              }]
            };
          }
        }
      );
    }

    const session = {
      sessionId: z.string().uuid()
    };

    tool(
      'terminal_capabilities',
      'Discover bounded standalone execution capabilities.',
      {},
      async p => provider.discover(p)
    );

    tool(
      'terminal_session_create',
      'Create a principal-owned restricted session.',
      { workId: z.string().min(1).max(128) },
      async (p, a) => provider.create(p, a)
    );

    tool(
      'terminal_command_submit',
      'Execute one explicitly supported native command.',
      {
        ...session,
        command: z.enum(COMMANDS)
      },
      async (p, a) => provider.submit(p, a)
    );

    tool(
      'terminal_session_status',
      'Read session lifecycle state.',
      session,
      async (p, a) => provider.status(p, a)
    );

    tool(
      'terminal_output_read',
      'Read bounded stdout and stderr.',
      {
        ...session,
        stdoutOffset: z.number().int().min(0).default(0),
        stderrOffset: z.number().int().min(0).default(0),
        maxBytes: z.number().int()
          .min(1).max(65536).default(16384)
      },
      async (p, a) => provider.read(p, a)
    );

    tool(
      'terminal_session_terminate',
      'Terminate a completed or idle session.',
      session,
      async (p, a) => provider.terminate(p, a)
    );

    tool(
      'terminal_evidence_get',
      'Read local execution measurements, not authority receipts.',
      session,
      async (p, a) => provider.evidence(p, a)
    );

    return mcp;
  }

  const http = createServer(async (req, res) => {
    try {
      const path = req.url;

      if (req.method === 'OPTIONS') {
        if (path !== '/mcp') {
          return json(res, 404, { error: 'NOT_FOUND' });
        }

        if (!applyBrowserCors(req, res, allowedBrowserOrigins)) {
          return json(res, 403, { error: 'BROWSER_ORIGIN_NOT_ALLOWED' });
        }

        res.writeHead(204);
        return res.end();
      }

      if (
        req.headers.origin &&
        !applyBrowserCors(req, res, allowedBrowserOrigins)
      ) {
        return json(res, 403, { error: 'BROWSER_ORIGIN_NOT_ALLOWED' });
      }

      if (
        path === '/.well-known/openai-apps-challenge' &&
        req.method === 'GET'
      ) {
        if (!openaiVerificationToken) {
          return json(res, 503, {
            error: 'DOMAIN_VERIFICATION_NOT_CONFIGURED'
          });
        }

        res.writeHead(200, {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store'
        });
        return res.end(openaiVerificationToken);
      }

      if (path === '/healthz' && req.method === 'GET') {
        return json(res, 200, {
          status: 'alive',
          service: 'leeway-standalone-terminal',
          identityConfigured: configured,
          authenticatedExecutionVerified: false,
          externalRuntimeRequired: false,
          deviceBridgeRequired: false,
          executionProfile: 'restricted-native'
        });
      }

      if (
        path === '/.well-known/oauth-protected-resource/mcp' &&
        req.method === 'GET'
      ) {
        if (!resource || !configured) {
          return json(res, 503, {
            error: 'RESOURCE_BINDING_UNAVAILABLE'
          });
        }

        return json(res, 200, {
          resource: resource.href,
          authorization_servers: [issuer],
          bearer_methods_supported: ['header']
        });
      }

      if (
        path !== '/mcp' ||
        !['GET', 'POST', 'DELETE'].includes(req.method)
      ) {
        return json(res, 404, {
          error: 'NOT_FOUND'
        });
      }

      if (!configured) {
        return json(res, 503, {
          error: 'IDENTITY_BINDING_UNAVAILABLE'
        });
      }

      let principal;

      try {
        principal = await verify(
          bearerFromHeaders(req.headers)
        );
      } catch {
        const challenge = metadataUrl
          ? `Bearer resource_metadata="${metadataUrl}"`
          : 'Bearer';

        return json(res, 401, {
          error: 'AUTHORIZATION_REQUIRED'
        }, {
          'www-authenticate': challenge
        });
      }

      const now = Date.now();

      for (const [id, entry] of transports) {
        if (
          entry.active === 0 &&
          now - entry.lastSeen > 900000
        ) {
          transports.delete(id);
          await entry.mcp.close().catch(() => {});
        }
      }

      const id = req.headers['mcp-session-id'];

      if (id) {
        const entry = transports.get(id);

        if (!entry || !samePrincipal(
          entry.owner, principal
        )) {
          return json(res, 404, {
            error: 'SESSION_NOT_FOUND'
          });
        }

        entry.lastSeen = now;
        entry.active++;

        try {
          await entry.transport.handleRequest(req, res);
        } finally {
          entry.active--;
        }

        return;
      }

      if (req.method !== 'POST') {
        return json(res, 400, {
          error: 'INITIALIZATION_REQUIRED'
        });
      }

      if (transports.size >= 32) {
        return json(res, 429, {
          error: 'TRANSPORT_CAPACITY_REACHED'
        });
      }

      const chunks = [];
      let bytes = 0;

      for await (const chunk of req) {
        bytes += chunk.length;

        if (bytes > 1048576) {
          return json(res, 413, {
            error: 'REQUEST_TOO_LARGE'
          });
        }

        chunks.push(chunk);
      }

      let message;

      try {
        message = JSON.parse(
          Buffer.concat(chunks).toString('utf8')
        );
      } catch {
        return json(res, 400, {
          error: 'INVALID_JSON'
        });
      }

      if (!isInitializeRequest(message)) {
        return json(res, 400, {
          error: 'INITIALIZATION_REQUIRED'
        });
      }

      if (transports.size >= 32) {
        return json(res, 429, {
          error: 'TRANSPORT_CAPACITY_REACHED'
        });
      }

      const sessionId = randomUUID();
      const mcp = createMcp(principal);

      const transport =
        new StreamableHTTPServerTransport({
          sessionIdGenerator: () => sessionId
        });

      const entry = {
        transport,
        mcp,
        owner: principal,
        lastSeen: Date.now(),
        active: 1
      };

      transports.set(sessionId, entry);

      try {
        await mcp.connect(transport);

        transport.onclose = () => {
          transports.delete(sessionId);
        };

        await transport.handleRequest(
          req, res, message
        );
      } catch (error) {
        transports.delete(sessionId);
        await mcp.close().catch(() => {});
        throw error;
      } finally {
        entry.active--;
      }

    } catch {
      json(res, 500, {
        error: 'TERMINAL_REQUEST_FAILED'
      });
    }
  });

  http.requestTimeout = 30000;
  http.headersTimeout = 10000;
  http.maxHeadersCount = 64;

  return http;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(
    process.argv[1]
  ).href
) {
  const host = process.env.HOST ??
    (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

  const port = Number(process.env.PORT ?? 4318);

  createStandaloneHttpService().listen(
    port,
    host,
    () => console.error(
      `Standalone Terminal listening on ${host}:${port}`
    )
  );
}
