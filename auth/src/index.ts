/**
 * Auth Service — Main Entry Point
 * Fastify HTTP server with OIDC/OAuth 2.1 endpoints
 */

import Fastify, { FastifyInstance } from 'fastify';
import { AuthService, AuthConfig, InMemoryStorage } from '../index';
import { defaultAuthConfig } from '../index';

async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || 'info',
      transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined,
    },
  });

  // Register plugins
  await app.register(import('@fastify/helmet'), {
    contentSecurityPolicy: false,
  });
  await app.register(import('@fastify/cors'), {
    origin: true,
    credentials: true,
  });
  await app.register(import('@fastify/rate-limit'), {
    max: 100,
    timeWindow: '1 minute',
  });

  // Health check
  app.get('/healthz', async () => ({ status: 'ok', service: 'auth', version: '1.0.0' }));

  // Initialize storage and service
  const storage = new InMemoryStorage();
  const config: AuthConfig = {
    ...defaultAuthConfig,
    issuer: process.env.AUTH_ISSUER || defaultAuthConfig.issuer,
    jwksUri: process.env.AUTH_JWKS_URI || defaultAuthConfig.jwksUri,
  };

  const authService = new AuthService(config, storage);
  await authService.initialize();

  // Seed test data
  await seedTestData(authService, storage);

  // ============ OIDC Discovery ============
  app.get('/.well-known/openid-configuration', async () => ({
    issuer: config.issuer,
    authorization_endpoint: `${config.issuer}/oauth/authorize`,
    token_endpoint: `${config.issuer}/oauth/token`,
    jwks_uri: config.jwksUri,
    revocation_endpoint: `${config.issuer}/oauth/revoke`,
    introspection_endpoint: `${config.issuer}/oauth/introspect`,
    scopes_supported: ['openid', 'profile', 'email', 'offline_access', 'payments:read', 'payments:write', 'accounts:read', 'accounts:write'],
    response_types_supported: ['code'],
    response_modes_supported: ['query', 'fragment'],
    grant_types_supported: ['authorization_code', 'client_credentials', 'refresh_token'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'client_secret_jwt', 'private_key_jwt'],
    claims_supported: ['sub', 'email', 'email_verified', 'name', 'preferred_username'],
    code_challenge_methods_supported: ['S256'],
  }));

  app.get('/.well-known/jwks.json', async () => authService.getJWKS());

  // ============ Authorization Endpoint ============
  app.get('/oauth/authorize', async (request, reply) => {
    const params = request.query as any;
    // In production: render login/consent UI
    // For now: auto-approve for test client
    if (params.client_id === 'test-client') {
      const code = await authService.createAuthorizationCode(
        'usr_testuser' as any,
        params.client_id,
        params.redirect_uri,
        params.scope,
        params.code_challenge,
        params.code_challenge_method,
        params.nonce
      );
      return reply.redirect(`${params.redirect_uri}?code=${code}&state=${params.state}`);
    }
    return reply.code(400).send({ error: 'invalid_client' });
  });

  // ============ Token Endpoint ============
  app.post('/oauth/token', async (request, reply) => {
    const body = request.body as any;
    const authHeader = request.headers.authorization;

    let clientId: string | undefined;
    let clientSecret: string | undefined;

    if (authHeader?.startsWith('Basic ')) {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString();
      [clientId, clientSecret] = decoded.split(':');
    } else {
      clientId = body.client_id;
      clientSecret = body.client_secret;
    }

    if (!clientId) {
      return reply.code(400).send({ error: 'invalid_request', error_description: 'Missing client_id' });
    }

    try {
      let result: any = null;

      switch (body.grant_type) {
        case 'authorization_code':
          result = await authService.exchangeAuthorizationCode(
            body.code,
            clientId,
            body.redirect_uri,
            body.code_verifier
          );
          break;
        case 'client_credentials':
          result = await authService.clientCredentialsGrant(clientId, body.scope || '');
          break;
        case 'refresh_token':
          result = await authService.refreshAccessToken(body.refresh_token, clientId);
          break;
        default:
          return reply.code(400).send({ error: 'unsupported_grant_type' });
      }

      if (!result) {
        return reply.code(400).send({ error: 'invalid_grant' });
      }

      return result;
    } catch (error) {
      app.log.error(error);
      return reply.code(500).send({ error: 'server_error' });
    }
  });

  // ============ Token Revocation ============
  app.post('/oauth/revoke', async (request, reply) => {
    const body = request.body as any;
    const authHeader = request.headers.authorization;

    let clientId: string | undefined;
    if (authHeader?.startsWith('Basic ')) {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString();
      [clientId] = decoded.split(':');
    } else {
      clientId = body.client_id;
    }

    if (!clientId) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    await authService.revokeToken({ token: body.token, token_type_hint: body.token_type_hint }, clientId);
    return reply.code(200).send({});
  });

  // ============ Token Introspection ============
  app.post('/oauth/introspect', async (request, reply) => {
    const body = request.body as any;
    const authHeader = request.headers.authorization;

    let clientId: string | undefined;
    if (authHeader?.startsWith('Basic ')) {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString();
      [clientId] = decoded.split(':');
    } else {
      clientId = body.client_id;
    }

    if (!clientId) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const result = await authService.introspectToken(body.token, clientId);
    return result;
  });

  // ============ Passkey Endpoints ============
  app.post('/passkey/register/start', async (request, reply) => {
    const body = request.body as any;
    try {
      const result = await authService.startPasskeyRegistration(body);
      return result;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.post('/passkey/register/finish', async (request, reply) => {
    const body = request.body as any;
    try {
      await authService.finishPasskeyRegistration(body);
      return { success: true };
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.post('/passkey/authenticate/start', async (request, reply) => {
    const body = request.body as any;
    try {
      const result = await authService.startPasskeyAuthentication(body);
      return result;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.post('/passkey/authenticate/finish', async (request, reply) => {
    const body = request.body as any;
    try {
      const result = await authService.finishPasskeyAuthentication(body);
      return result;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // ============ Password Auth ============
  app.post('/auth/password', async (request, reply) => {
    const { email, password } = request.body as any;
    try {
      const result = await authService.authenticatePassword(email, password);
      if (!result) {
        return reply.code(401).send({ error: 'invalid_credentials' });
      }
      return result;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // ============ Policy Evaluation ============
  app.post('/policy/evaluate', async (request, reply) => {
    const body = request.body as any;
    const result = await authService.evaluatePolicy(body);
    return result;
  });

  // ============ Payment Identity ============
  app.get('/identity/payment/:userId', async (request, reply) => {
    const { userId } = request.params as any;
    const clientId = request.headers['x-client-id'] as string || 'unknown';
    const identity = await authService.getPaymentIdentity(userId as any, clientId as any);
    if (!identity) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return identity;
  });

  return app;
}

async function seedTestData(authService: AuthService, storage: InMemoryStorage): Promise<void> {
  // Create test user
  await storage.createUser({
    id: 'usr_testuser',
    email: 'test@example.com',
    emailVerified: true,
    displayName: 'Test User',
    status: 'ACTIVE',
    metadata: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Create test organization
  await storage.createOrganization({
    id: 'org_testorg',
    name: 'Test Organization',
    slug: 'test-org',
    status: 'ACTIVE',
    metadata: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Create membership with admin role
  await storage.createMembership({
    id: 'mem_1',
    userId: 'usr_testuser',
    organizationId: 'org_testorg',
    roles: ['admin', 'billing'],
    attributes: {},
    createdAt: new Date(),
  });

  // Create test OAuth client
  await storage.createClient({
    id: 'test-client',
    secretHash: new Uint8Array(),
    name: 'Test Client',
    redirectUris: ['http://localhost:3000/callback'],
    grantTypes: ['authorization_code', 'refresh_token', 'client_credentials'],
    scopes: ['openid', 'profile', 'email', 'offline_access', 'payments:read', 'payments:write'],
    tokenEndpointAuthMethod: 'client_secret_basic',
    metadata: {},
    createdAt: new Date(),
  });
}

async function main(): Promise<void> {
  const app = await buildApp();
  const port = parseInt(process.env.PORT || '8080', 10);
  const host = process.env.HOST || '0.0.0.0';

  try {
    await app.listen({ port, host });
    console.log(`Auth service listening on http://${host}:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();