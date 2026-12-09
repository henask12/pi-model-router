/**
 * Payment Ledger — Core Types
 * Shared with auth/ via @company/payment-types
 */

export type AccountId = `acc_${string}`;
export type TxId = `txn_${string}`;
export type CustomerId = `cus_${string}`;
export type OrganizationId = `org_${string}`;

export type Currency = 'USD' | 'EUR' | 'GBP' | 'JPY' | 'CAD' | 'AUD' | 'CHF' | 'CNY';

export type AccountType =
  | 'CHECKING'
  | 'SAVINGS'
  | 'ESCROW'
  | 'LEDGER'
  | 'MERCHANT'
  | 'PLATFORM';

export type AccountStatus =
  | 'ACTIVE'
  | 'FROZEN'
  | 'CLOSED'
  | 'PENDING_KYC'
  | 'PENDING_APPROVAL'
  | 'SUSPENDED';

export type TxType =
  | 'TRANSFER'
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'FEE'
  | 'REVERSAL'
  | 'REFUND'
  | 'CHARGEBACK'
  | 'INTEREST'
  | 'ADJUSTMENT';

export type TxStatus =
  | 'PENDING'
  | 'COMMITTED'
  | 'FAILED'
  | 'REVERTED'
  | 'CANCELLED';

export interface Account {
  id: AccountId;
  organizationId: OrganizationId;
  ownerId: CustomerId;
  type: AccountType;
  currency: Currency;
  status: AccountStatus;
  name?: string;
  description?: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  closedAt?: Date;
}

export interface Transaction {
  id: TxId;
  type: TxType;
  status: TxStatus;
  debitAccountId: AccountId;
  creditAccountId: AccountId;
  amount: Decimal;
  currency: Currency;
  idempotencyKey: string;
  debitNonce: number;
  creditNonce: number;
  reference?: string;
  description?: string;
  metadata: Record<string, unknown>;
  failureReason?: string;
  createdAt: Date;
  committedAt?: Date;
  revertedAt?: Date;
  revertedBy?: TxId;
}

export interface Balance {
  accountId: AccountId;
  currency: Currency;
  posted: Decimal;      // Committed transactions
  pending: Decimal;     // Authorized but not settled
  available: Decimal;   // posted - holds
  holds: Decimal;       // Authorization holds
  updatedAt: Date;
}

export interface LedgerEntry {
  id: string;           // ULID
  transactionId: TxId;
  accountId: AccountId;
  direction: 'DEBIT' | 'CREDIT';
  amount: Decimal;
  currency: Currency;
  balanceAfter: Decimal;
  description?: string;
  createdAt: Date;
}

export interface TransferRequest {
  debitAccountId: AccountId;
  creditAccountId: AccountId;
  amount: Decimal;
  currency: Currency;
  idempotencyKey: string;
  reference?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface TransferResponse {
  transactionId: TxId;
  status: TxStatus;
  committedAt?: Date;
}

export interface AccountCreateRequest {
  organizationId: OrganizationId;
  ownerId: CustomerId;
  type: AccountType;
  currency: Currency;
  name?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface AccountUpdateRequest {
  name?: string;
  description?: string;
  status?: AccountStatus;
  metadata?: Record<string, unknown>;
}

export interface ListTransactionsRequest {
  accountId?: AccountId;
  organizationId?: OrganizationId;
  type?: TxType;
  status?: TxStatus;
  currency?: Currency;
  fromDate?: Date;
  toDate?: Date;
  limit?: number;
  cursor?: string;
}

export interface ListTransactionsResponse {
  transactions: Transaction[];
  nextCursor?: string;
  hasMore: boolean;
}

// Decimal as string to preserve precision in JSON
export type Decimal = string;

export function parseDecimal(value: string | number): Decimal {
  return typeof value === 'number' ? value.toFixed(18).replace(/\.?0+$/, '') : value;
}

export function add(a: Decimal, b: Decimal): Decimal {
  const [ai, bi] = [BigInt(a.replace('.', '')), BigInt(b.replace('.', ''))];
  // This is simplified; use a proper decimal library in production
  return (Number(ai) + Number(bi)).toFixed(18).replace(/\.?0+$/, '');
}

export function subtract(a: Decimal, b: Decimal): Decimal {
  const [ai, bi] = [BigInt(a.replace('.', '')), BigInt(b.replace('.', ''))];
  return (Number(ai) - Number(bi)).toFixed(18).replace(/\.?0+$/, '');
}

export function compare(a: Decimal, b: Decimal): number {
  const [ai, bi] = [BigInt(a.replace('.', '')), BigInt(b.replace('.', ''))];
  return ai > bi ? 1 : ai < bi ? -1 : 0;
}

export function isPositive(a: Decimal): boolean {
  return compare(a, '0') > 0;
}

export function isZero(a: Decimal): boolean {
  return compare(a, '0') === 0;
}