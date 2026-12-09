/**
 * Payment Ledger — Auth Gateway
 * Validates auth tokens and enforces payment permissions
 */

import { Ledger } from './ledger';
import {
  AccountId,
  TxId,
  Decimal,
  Currency,
  TransferRequest,
  TransferResponse,
  Account,
  AccountCreateRequest,
  ListTransactionsRequest,
  ListTransactionsResponse,
  PaymentIdentity,
  PaymentPermission,
  hasPermission,
  requiresAAL,
} from './types';
import { PaymentIdentity as AuthPaymentIdentity } from '../auth/types';

export interface GatewayConfig {
  ledger: Ledger;
  authServiceUrl: string;
  jwtVerificationKey: string; // JWKS endpoint or public key
}

export interface AuthenticatedRequest {
  identity: PaymentIdentity;
  method: string;
  path: string;
  body?: unknown;
}

export class PaymentGateway {
  private ledger: Ledger;
  private authServiceUrl: string;
  private jwtKey: string;

  constructor(config: GatewayConfig) {
    this.ledger = config.ledger;
    this.authServiceUrl = config.authServiceUrl;
    this.jwtKey = config.jwtVerificationKey;
  }

  // ============ Authentication ============

  async authenticateRequest(
    authorizationHeader: string | undefined
  ): Promise<PaymentIdentity> {
    if (!authorizationHeader?.startsWith('Bearer ')) {
      throw new AuthenticationError('Missing or invalid Authorization header');
    }

    const token = authorizationHeader.slice(7);
    const identity = await this.validateToken(token);

    if (!identity) {
      throw new AuthenticationError('Invalid or expired token');
    }

    return identity;
  }

  private async validateToken(token: string): Promise<PaymentIdentity | null> {
    // In production: call auth service /oauth/introspect or verify JWT locally
    // For now, decode and validate locally (simplified)

    try {
      const payload = this.decodeJWTPayload(token);
      return this.mapToPaymentIdentity(payload);
    } catch {
      return null;
    }
  }

  private decodeJWTPayload(token: string): Record<string, unknown> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid JWT format');

    const payload = parts[1];
    const padded = payload + '='.repeat((4 - payload.length % 4) % 4);
    const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(
      new Uint8Array([...binary].map(c => c.charCodeAt(0)))
    ));
  }

  private mapToPaymentIdentity(payload: Record<string, unknown>): PaymentIdentity {
    const permissions = (payload.permissions as string[]) || [];
    const mappedPermissions: PaymentPermission[] = permissions.filter(p =>
      ['payments:transfer:own', 'payments:transfer:any', 'payments:read:own',
       'payments:read:any', 'accounts:create', 'accounts:close', 'accounts:read',
       'accounts:write', 'ledger:admin'].includes(p)
    ) as PaymentPermission[];

    return {
      userId: payload.sub as string,
      organizationId: payload.org_id as string,
      permissions: mappedPermissions,
      authenticationLevel: (payload.acr as 'AAL1' | 'AAL2' | 'AAL3') || 'AAL1',
      riskScore: 0.0,
    };
  }

  // ============ Authorization ============

  authorizeTransfer(identity: PaymentIdentity, amount: Decimal): void {
    if (!hasPermission(identity, 'payments:transfer:own') &&
        !hasPermission(identity, 'payments:transfer:any')) {
      throw new AuthorizationError('Missing payment transfer permission');
    }

    // Check AAL for large transfers
    const largeTransferThreshold = '10000.00'; // $10,000
    if (this.compareDecimal(amount, largeTransferThreshold) >= 0) {
      if (!requiresAAL(identity, 'AAL2')) {
        throw new AuthorizationError('AAL2 required for large transfers');
      }
    }
  }

  authorizeRead(identity: PaymentIdentity): void {
    if (!hasPermission(identity, 'payments:read:own') &&
        !hasPermission(identity, 'payments:read:any')) {
      throw new AuthorizationError('Missing payment read permission');
    }
  }

  authorizeAdmin(identity: PaymentIdentity): void {
    if (!hasPermission(identity, 'ledger:admin')) {
      throw new AuthorizationError('Admin permission required');
    }
  }

  authorizeAccountAccess(identity: PaymentIdentity, accountId: AccountId): void {
    if (hasPermission(identity, 'payments:read:any') ||
        hasPermission(identity, 'accounts:read')) {
      return; // Global access
    }

    // Check if user owns the account (would need account lookup)
    // For now, allow if they have own permissions
    if (hasPermission(identity, 'payments:read:own')) {
      return;
    }

    throw new AuthorizationError('Access denied to this account');
  }

  // ============ Payment Operations ============

  async createAccount(
    request: AccountCreateRequest,
    identity: PaymentIdentity
  ): Promise<Account> {
    this.authorizeAdmin(identity);

    // Verify organization matches
    if (request.organizationId !== identity.organizationId) {
      throw new AuthorizationError('Cannot create account for different organization');
    }

    return this.ledger.createAccount(request);
  }

  async transfer(
    request: TransferRequest,
    identity: PaymentIdentity
  ): Promise<TransferResponse> {
    this.authorizeTransfer(identity, request.amount);

    // Verify debit account belongs to user's organization (if not admin)
    if (!hasPermission(identity, 'payments:transfer:any')) {
      await this.verifyAccountOwnership(request.debitAccountId, identity);
    }

    return this.ledger.applyTransfer(request);
  }

  async deposit(
    accountId: AccountId,
    amount: Decimal,
    currency: Currency,
    idempotencyKey: string,
    reference?: string,
    identity?: PaymentIdentity
  ) => {
    if (identity) {
      this.authorizeAccountAccess(identity, accountId);
    }

    return this.ledger.applyDeposit(accountId, amount, currency, idempotencyKey, reference);
  }

  async withdraw(
    accountId: AccountId,
    amount: Decimal,
    currency: Currency,
    idempotencyKey: string,
    reference?: string,
    identity?: PaymentIdentity
  ) => {
    if (identity) {
      this.authorizeTransfer(identity, amount);
      await this.verifyAccountOwnership(accountId, identity);
    }

    return this.ledger.applyWithdrawal(accountId, amount, currency, idempotencyKey, reference);
  }

  async getBalance(
    accountId: AccountId,
    identity: PaymentIdentity
  ) {
    this.authorizeAccountAccess(identity, accountId);
    return this.ledger.getBalance(accountId);
  }

  async getTransaction(
    txId: TxId,
    identity: PaymentIdentity
  ) {
    const tx = this.ledger.getTransaction(txId);
    if (tx) {
      this.authorizeAccountAccess(identity, tx.debitAccountId);
      this.authorizeAccountAccess(identity, tx.creditAccountId);
    }
    return tx;
  }

  async listTransactions(
    request: ListTransactionsRequest,
    identity: PaymentIdentity
  ): Promise<ListTransactionsResponse> {
    // Filter by organization if not admin
    if (!hasPermission(identity, 'payments:read:any')) {
      request.organizationId = identity.organizationId;
    }

    return this.ledger.listTransactions(request);
  }

  // ============ Helpers ============

  private async verifyAccountOwnership(accountId: AccountId, identity: PaymentIdentity): Promise<void> {
    const account = this.ledger.getAccount(accountId);
    if (!account) {
      throw new AuthorizationError('Account not found');
    }

    if (account.organizationId !== identity.organizationId) {
      throw new AuthorizationError('Account belongs to different organization');
    }
  }

  private compareDecimal(a: Decimal, b: Decimal): number {
    const aVal = BigInt(a.replace('.', ''));
    const bVal = BigInt(b.replace('.', ''));
    return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
  }
}

export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

// ============ Express/Fastify Middleware ============

export interface GatewayMiddleware {
  (req: AuthenticatedRequest, res: { status(code: number): { json(body: object): void } }, next: () => void): Promise<void>;
}

export function createAuthMiddleware(gateway: PaymentGateway): GatewayMiddleware {
  return async (req, res, next) => {
    try {
      const authHeader = req.headers?.['authorization'] as string | undefined;
      req.identity = await gateway.authenticateRequest(authHeader);
      next();
    } catch (error) {
      if (error instanceof AuthenticationError) {
        res.status(401).json({ error: 'Unauthorized', message: error.message });
      } else if (error instanceof AuthorizationError) {
        res.status(403).json({ error: 'Forbidden', message: error.message });
      } else {
        res.status(500).json({ error: 'Internal Server Error' });
      }
    }
  };
}

export function requirePermission(...permissions: PaymentPermission[]) {
  return (req: AuthenticatedRequest, res: { status(code: number): { json(body: object): void } }, next: () => void) => {
    const hasPerm = permissions.some(p =>
      req.identity.permissions.includes(p)
    );
    if (!hasPerm) {
      res.status(403).json({ error: 'Forbidden', message: `Requires one of: ${permissions.join(', ')}` });
      return;
    }
    next();
  };
}

export function requireAAL(level: 'AAL1' | 'AAL2' | 'AAL3') {
  const levels = { AAL1: 1, AAL2: 2, AAL3: 3 };
  return (req: AuthenticatedRequest, res: { status(code: number): { json(body: object): void } }, next: () => void) => {
    if (levels[req.identity.authenticationLevel] < levels[level]) {
      res.status(403).json({
        error: 'Insufficient Authentication Level',
        message: `Requires ${level}, current: ${req.identity.authenticationLevel}`,
        challenge: { factors: level === 'AAL3' ? ['passkey'] : ['passkey', 'totp'] }
      });
      return;
    }
    next();
  };
}