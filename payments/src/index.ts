/**
 * Payment Ledger — Main Entry Point
 * Fastify HTTP server with ledger operations
 */

import Fastify, { FastifyInstance } from 'fastify';
import { createPaymentsModule, defaultLedgerConfig, defaultGatewayConfig, PaymentsModule } from '../index';
import { PaymentGateway, GatewayConfig } from '../gateway';

async function buildApp(module: PaymentsModule): Promise<FastifyInstance> {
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

  // Health check
  app.get('/healthz', async () => ({ status: 'ok', service: 'payments', version: '1.0.0' }));

  // ============ Account Management ============
  app.post('/v1/accounts', async (request, reply) => {
    const body = request.body as any;
    try {
      const account = module.ledger.createAccount(body);
      return reply.code(201).send(account);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.get('/v1/accounts/:accountId', async (request, reply) => {
    const { accountId } = request.params as any;
    const account = module.ledger.getAccount(accountId);
    if (!account) {
      return reply.code(404).send({ error: 'Account not found' });
    }
    return account;
  });

  app.patch('/v1/accounts/:accountId', async (request, reply) => {
    const { accountId } = request.params as any;
    const body = request.body as any;
    const account = module.ledger.updateAccount(accountId, body);
    if (!account) {
      return reply.code(404).send({ error: 'Account not found' });
    }
    return account;
  });

  app.post('/v1/accounts/:accountId/activate', async (request, reply) => {
    const { accountId } = request.params as any;
    const account = module.ledger.activateAccount(accountId);
    if (!account) {
      return reply.code(404).send({ error: 'Account not found' });
    }
    return account;
  });

  app.post('/v1/accounts/:accountId/freeze', async (request, reply) => {
    const { accountId } = request.params as any;
    const account = module.ledger.freezeAccount(accountId);
    if (!account) {
      return reply.code(404).send({ error: 'Account not found' });
    }
    return account;
  });

  app.post('/v1/accounts/:accountId/close', async (request, reply) => {
    const { accountId } = request.params as any;
    try {
      const account = module.ledger.closeAccount(accountId);
      if (!account) {
        return reply.code(404).send({ error: 'Account not found' });
      }
      return account;
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // ============ Balance ============
  app.get('/v1/accounts/:accountId/balance', async (request, reply) => {
    const { accountId } = request.params as any;
    const balance = module.ledger.getBalance(accountId);
    if (!balance) {
      return reply.code(404).send({ error: 'Account not found' });
    }
    return balance;
  });

  // ============ Transfers ============
  app.post('/v1/transfers', async (request, reply) => {
    const body = request.body as any;
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
      return reply.code(400).send({ error: 'Idempotency-Key header required' });
    }

    try {
      const result = module.ledger.applyTransfer({ ...body, idempotencyKey });
      return reply.code(202).send(result);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // ============ Deposits/Withdrawals ============
  app.post('/v1/accounts/:accountId/deposit', async (request, reply) => {
    const { accountId } = request.params as any;
    const body = request.body as any;
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
      return reply.code(400).send({ error: 'Idempotency-Key header required' });
    }

    try {
      const tx = module.ledger.applyDeposit(accountId, body.amount, body.currency, idempotencyKey, body.reference);
      return reply.code(201).send(tx);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  app.post('/v1/accounts/:accountId/withdraw', async (request, reply) => {
    const { accountId } = request.params as any;
    const body = request.body as any;
    const idempotencyKey = request.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
      return reply.code(400).send({ error: 'Idempotency-Key header required' });
    }

    try {
      const tx = module.ledger.applyWithdrawal(accountId, body.amount, body.currency, idempotencyKey, body.reference);
      return reply.code(201).send(tx);
    } catch (error: any) {
      return reply.code(400).send({ error: error.message });
    }
  });

  // ============ Transactions ============
  app.get('/v1/transactions/:txId', async (request, reply) => {
    const { txId } = request.params as any;
    const tx = module.ledger.getTransaction(txId);
    if (!tx) {
      return reply.code(404).send({ error: 'Transaction not found' });
    }
    return tx;
  });

  app.get('/v1/transactions', async (request, reply) => {
    const query = request.query as any;
    const result = module.ledger.listTransactions(query);
    return result;
  });

  // ============ Ledger Info ============
  app.get('/v1/ledger/state', async () => {
    const state = module.ledger.getState();
    return {
      totalAccounts: state.ledgerMetadata.totalAccounts,
      totalTransactions: state.ledgerMetadata.totalTransactions,
      lastSequence: state.ledgerMetadata.lastSequence,
    };
  });

  return app;
}

async function main(): Promise<void> {
  // Initialize ledger
  const ledgerConfig = {
    ...defaultLedgerConfig,
    nodeId: process.env.NODE_ID || defaultLedgerConfig.nodeId,
    region: process.env.REGION || defaultLedgerConfig.region,
  };

  const gatewayConfig: GatewayConfig = {
    ...defaultGatewayConfig,
    ledger: null as any,
    authServiceUrl: process.env.AUTH_SERVICE_URL || defaultGatewayConfig.authServiceUrl,
    jwtVerificationKey: process.env.JWT_VERIFICATION_KEY || defaultGatewayConfig.jwtVerificationKey,
  };

  const module = createPaymentsModule({ ledger: ledgerConfig, gateway: gatewayConfig });
  gatewayConfig.ledger = module.ledger;

  const app = await buildApp(module);
  const port = parseInt(process.env.PORT || '8080', 10);
  const host = process.env.HOST || '0.0.0.0';

  try {
    await app.listen({ port, host });
    console.log(`Payments service listening on http://${host}:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();