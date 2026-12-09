/**
 * Shared Types — Re-exports from payments/ and auth/
 * Single source of truth for cross-service contracts
 */

// Payment Types
export {
  // IDs
  AccountId,
  TxId,
  CustomerId,
  OrganizationId,

  // Enums
  Currency,
  AccountType,
  AccountStatus,
  TxType,
  TxStatus,

  // Entities
  Account,
  Transaction,
  Balance,
  LedgerEntry,

  // Requests/Responses
  TransferRequest,
  TransferResponse,
  AccountCreateRequest,
  AccountUpdateRequest,
  ListTransactionsRequest,
  ListTransactionsResponse,

  // Utilities
  Decimal,
  parseDecimal,
  add,
  subtract,
  compare,
  isPositive,
  isZero,
} from '../../payments/types';

// Auth Types
export {
  // IDs
  UserId,
  OrganizationId as AuthOrganizationId,
  ClientId,
  SessionId,
  CredentialId,
  DeviceId,

  // Enums
  UserStatus,
  OrganizationStatus,
  CredentialType,
  AuthMethod,
  AAL,
  GrantType,

  // Entities
  User,
  Credential,
  Session,
  Organization,
  Membership,
  OAuthClient,

  // Tokens
  AccessTokenClaims,
  IDTokenClaims,
  RefreshToken,
  TokenResponse,
  IntrospectionResponse,
  JWKS,
  JWK,

  // Flows
  AuthorizationRequest,
  TokenRequest,
  RevocationRequest,
  PasskeyRegistrationStartRequest,
  PasskeyRegistrationStartResponse,
  PasskeyRegistrationFinishRequest,
  PasskeyAuthenticationStartRequest,
  PasskeyAuthenticationStartResponse,
  PasskeyAuthenticationFinishRequest,

  // Policy
  PolicyDecisionRequest,
  PolicyDecisionResponse,

  // Context
  AuthContext,
  PaymentIdentity,
  PaymentPermission,
  PAYMENT_PERMISSIONS,
  hasPermission,
  requiresAAL,
} from '../../auth/types';

// ============ Cross-Service Contracts ============

/**
 * Identity passed from Auth Gateway to Payment Ledger
 * Used in X-Identity header or request context
 */
export interface ServiceIdentity {
  userId: string;
  organizationId?: string;
  clientId?: string;
  sessionId?: string;
  permissions: PaymentPermission[];
  roles: string[];
  authenticationLevel: AAL;
  riskScore: number;
  ip?: string;
  userAgent?: string;
  deviceId?: string;
  mfaVerified: boolean;
  authenticatedAt: Date;
}

/**
 * Payment operation authorization context
 * Attached to each ledger operation for audit
 */
export interface PaymentAuthContext {
  identity: ServiceIdentity;
  operation: 'transfer' | 'deposit' | 'withdrawal' | 'read' | 'admin';
  resourceIds: string[]; // Account IDs, Transaction IDs
  amount?: string;
  currency?: string;
  idempotencyKey: string;
  timestamp: Date;
}

/**
 * Audit event emitted by payment ledger
 * Consumed by auth service for anomaly detection
 */
export interface PaymentAuditEvent {
  eventId: string;
  eventType: 'transfer' | 'deposit' | 'withdrawal' | 'account_created' | 'account_updated' | 'balance_query';
  authContext: PaymentAuthContext;
  result: 'success' | 'failure' | 'denied';
  errorCode?: string;
  errorMessage?: string;
  timestamp: Date;
  metadata: Record<string, unknown>;
}

/**
 * Webhook payload for auth service notifications
 */
export interface AuthWebhookPayload {
  event: 'user.created' | 'user.updated' | 'user.deleted' |
         'credential.added' | 'credential.removed' |
         'session.revoked' | 'mfa.enabled' | 'mfa.disabled' |
         'organization.created' | 'organization.updated' |
         'membership.added' | 'membership.removed' | 'membership.updated';
  timestamp: Date;
  payload: Record<string, unknown>;
  signature: string; // HMAC-SHA256 of payload
}

// ============ Error Types ============

export class ServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export class ValidationError extends ServiceError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', 400, details);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends ServiceError {
  constructor(message: string = 'Authentication required') {
    super(message, 'AUTHENTICATION_ERROR', 401);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends ServiceError {
  constructor(message: string = 'Insufficient permissions') {
    super(message, 'AUTHORIZATION_ERROR', 403);
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends ServiceError {
  constructor(resource: string, id: string) {
    super(`${resource} not found: ${id}`, 'NOT_FOUND', 404, { resource, id });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends ServiceError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'CONFLICT', 409, details);
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends ServiceError {
  constructor(retryAfter: number) {
    super('Rate limit exceeded', 'RATE_LIMITED', 429, { retryAfter });
    this.name = 'RateLimitError';
  }
}

export class InsufficientFundsError extends ServiceError {
  constructor(accountId: string, required: string, available: string) {
    super('Insufficient funds', 'INSUFFICIENT_FUNDS', 400, { accountId, required, available });
    this.name = 'InsufficientFundsError';
  }
}

export class IdempotencyError extends ServiceError {
  constructor(key: string, existingId: string) {
    super('Idempotency key already used', 'IDEMPOTENCY_CONFLICT', 409, { key, existingId });
    this.name = 'IdempotencyError';
  }
}

// ============ Utility Types ============

export type AsyncResult<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export function ok<T>(value: T): AsyncResult<T> {
  return { ok: true, value };
}

export function err<E>(error: E): AsyncResult<never, E> {
  return { ok: false, error };
}

export type PaginatedResponse<T> = {
  data: T[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
    hasMore: boolean;
  };
};

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  meta?: Record<string, unknown>;
}

export function success<T>(data: T, meta?: Record<string, unknown>): ApiResponse<T> {
  return { success: true, data, meta };
}

export function failure(code: string, message: string, details?: Record<string, unknown>): ApiResponse<never> {
  return { success: false, error: { code, message, details } };
}