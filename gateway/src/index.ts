/**
 * API Gateway — Main Entry Point
 * Unified API with Auth + Payments integration
 */

import Fastify, { FastifyInstance } from 'fastify';
import { PaymentGateway, createAuthMiddleware, requirePermission, requireAAL, GatewayConfig } from '../payments/gateway';
import { Ledger } from '../payments/ledger';
import { defaultLedgerConfig } from '../payments/index';

async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || 'info',
      transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined,
    },
  });

  // Register plugins
  await app.register(import('@fastify/helmet'), { contentSecurityPolicy: false });
  await app.register(import('@fastify/cors'), { origin: true, credentials: true });
  await app.register(import('@fastify/rate-limit'), { max: 1000, timeWindow: '1 minute' });
  await app.register(import('@fastify/swagger'), {
    openapi: {
      info: {
        title: 'Payment Ledger API',
        version: '1.0.0',
        description: 'Unified API for authentication and payment operations',
      },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
      security: [{ bearerAuth: [] }],
    },
  });
  await app.register(import('@fastify/swagger-ui'), {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
  });

  // Health check
  app.get('/healthz', async () => ({ status: 'ok', service: 'gateway', version: '1.0.0' }));

  // Initialize downstream services
  const ledger = new Ledger(defaultLedgerConfig);
  const gateway = new PaymentGateway({
    ledger,
    authServiceUrl: process.env.AUTH_SERVICE_URL || 'http://auth-service:8080',
    jwtVerificationKey: process.env.JWT_VERIFICATION_KEY || '',
  });

  // Auth middleware
  const authMiddleware = createAuthMiddleware(gateway);
  app.addHook('preHandler', authMiddleware);

  // ============ Public Endpoints (no auth) ============
  app.post('/auth/token', async (request, reply) => {
    // Proxy to auth service
    const response = await fetch(`${gateway.authServiceUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(request.body as any).toString(),
    });
    return reply.code(response.status).send(await response.json());
  });

  app.get('/.well-known/jwks.json', async (request, reply) => {
    const response = await fetch(`${gateway.authServiceUrl}/.well-known/jwks.json`);
    return reply.code(response.status).send(await response.json());
  });

  app.get('/.well-known/openid-configuration', async (request, reply) => {
    const response = await fetch(`${gateway.authServiceUrl}/.well-known/openid-configuration`);
    return reply.code(response.status).send(await response.json());
  });

  // ============ Protected Endpoints ============

  // Account Management (Admin only)
  app.post('/v1/accounts', { preHandler: [requirePermission('accounts:create', 'ledger:admin')] }, async (request, reply) => {
    const body = request.body as any;
    const identity = (request as any).identity;
    body.organizationId = identity.organizationId;
    try {
      const account = await gateway.createAccount(body, identity);
      return reply.code(201).send(account);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.get('/v1/accounts/:accountId', { preHandler: [requirePermission('accounts:read')] }, async (request, reply) => {
    const { accountId } = request.params as any;
    const identity = (request as any).identity;
    try {
      gateway.authorizeAccountAccess(identity, accountId);
      const account = gateway.ledger.getAccount(accountId);
      if (!account) return reply.code(404).send({ error: 'Account not found' });
      return account;
    } catch (error: any) {
      return reply.code(403).send({ error: error.message });
    }
  });

  // Balance (Read permission)
  app.get('/v1/accounts/:accountId/balance', { preHandler: [requirePermission('accounts:read', 'payments:read:own', 'payments:read:any')] }, async (request, reply) => {
    const { accountId } = request.params as any;
    const identity = (request as any).identity;
    try {
      gateway.authorizeAccountAccess(identity, accountId);
      const balance = await gateway.getBalance(accountId, identity);
      if (!balance) return reply.code(404).send({ error: 'Account not found' });
      return balance;
    } catch (error: any) {
      return reply.code(403).send({ error: error.message });
    }
  });

  // Transfers (Transfer permission + AAL2 for large amounts)
  app.post('/v1/transfers', { preHandler: [requirePermission('payments:transfer:own', 'payments:transfer:any')] }, async (request, reply) => {
    const body = request.body as any;
    const identity = (request as any).identity;
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
      return reply.code(400).send({ error: 'Idempotency-Key header required' });
    }

    try {
      // Check AAL for large transfers
      const largeThreshold = '10000.00';
      if (Number(body.amount) >= Number(largeThreshold)) {
        requireAAL('AAL2')(request, reply, () => {});
      }

      const result = await gateway.transfer({ ...body, idempotencyKey }, identity);
      return reply.code(202).send(result);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // Deposits
  app.post('/v1/accounts/:accountId/deposit', { preHandler: [requirePermission('payments:transfer:own', 'payments:transfer:any')] }, async (request, reply) => {
    const { accountId } = request.params as any;
    const body = request.body as any;
    const identity = (request as any).identity;
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
      return reply.code(400).send({ error: 'Idempotency-Key header required' });
    }

    try {
      const tx = await gateway.deposit(accountId, body.amount, body.currency, idempotencyKey, body.reference, identity);
      return reply.code(201).send(tx);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // Withdrawals
  app.post('/v1/accounts/:accountId/withdraw', { preHandler: [requirePermission('payments:transfer:own', 'payments:transfer:any')] }, async (request, reply) => {
    const { accountId } = request.params as any;
    const body = request.body as any;
    const identity = (request as any).identity;
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
      return reply.code(400).send({ error: 'Idempotency-Key header required' });
    }

    try {
      const tx = await gateway.withdraw(accountId, body.amount, body.currency, idempotencyKey, body.reference, identity);
      return reply.code(201).send(tx);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // Transactions
  app.get('/v1/transactions/:txId', { preHandler: [requirePermission('payments:read:own', 'payments:read:any')] }, async (request, reply) => {
    const { txId } = request.params as any;
    const identity = (request as any).identity;
    try {
      const tx = await gateway.getTransaction(txId, identity);
      if (!tx) return reply.code(404).send({ error: 'Transaction not found' });
      return tx;
    } catch (error: any) {
      return reply.code(403).send({ error: error.message });
    }
  });

  app.get('/v1/transactions', { preHandler: [requirePermission('payments:read:own', 'payments:read:any')] }, async (request, reply) => {
    const query = request.query as any;
    const identity = (request as any).identity;
    try {
      const result = await gateway.listTransactions(query, identity);
      return result;
    } catch (error: any) {
      return reply.code(403).send({ error: error.message });
    }
  });

  // Admin endpoints
  app.post('/v1/admin/accounts/:accountId/freeze', { preHandler: [requirePermission('ledger:admin')] }, async (request, reply) => {
    const { accountId } = request.params as any;
    const account = gateway.ledger.freezeAccount(accountId);
    if (!account) return reply.code(404).send({ error: 'Account not found' });
    return account;
  });

  app.post('/v1/admin/accounts/:accountId/close', { preHandler: [requirePermission('ledger:admin')] }, async (request, reply) => {
    const { accountId } = request.params as any;
    try {
      const account = gateway.ledger.closeAccount(accountId);
      if (!account) return reply.code(404).send({ error: 'Account not found' });
      return account;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // Ledger state
  app.get('/v1/ledger/state', { preHandler: [requirePermission('ledger:admin')] }, async () => {
    const state = gateway.ledger.getState();
    return {
      totalAccounts: state.ledgerMetadata.totalAccounts,
      totalTransactions: state.ledgerMetadata.totalTransactions,
      lastSequence: state.ledgerMetadata.lastSequence,
    };
  });

  return app;
}

async function main(): Promise<void> {
  const app = await buildApp();
  const port = parseInt(process.env.PORT || '8080', 10);
  const host = process.env.HOST || '0.0.0.0';

  try {
    await app.listen({ port, host });
    console.log(`Gateway listening on http://${host}:${port}`);
    console.log(`API docs available at http://${host}:${port}/docs`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();