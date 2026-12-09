/**
 * Payments Ledger — Core Ledger Service
 * Deterministic state machine for financial transactions
 */

import {
  Account,
  AccountId,
  AccountType,
  AccountStatus,
  Currency,
  Transaction,
  TxId,
  TxType,
  TxStatus,
  Balance,
  LedgerEntry,
  TransferRequest,
  TransferResponse,
  AccountCreateRequest,
  ListTransactionsRequest,
  ListTransactionsResponse,
  Decimal,
  OrganizationId,
  CustomerId,
} from './types';

export interface LedgerConfig {
  nodeId: string;
  region: string;
  shardCount: number;
  snapshotInterval: number;
  maxTxPerBlock: number;
}

export interface LedgerState {
  accounts: Map<AccountId, Account>;
  transactions: Map<TxId, Transaction>;
  balances: Map<AccountId, Balance>;
  nonces: Map<AccountId, number>;
  ledgerMetadata: {
    lastSequence: number;
    lastSnapshotSequence: number;
    totalTransactions: number;
    totalAccounts: number;
  };
}

export class Ledger {
  private state: LedgerState;
  private config: LedgerConfig;
  private sequence: number = 0;

  constructor(config: LedgerConfig) {
    this.config = config;
    this.state = this.initializeState();
  }

  private initializeState(): LedgerState {
    return {
      accounts: new Map(),
      transactions: new Map(),
      balances: new Map(),
      nonces: new Map(),
      ledgerMetadata: {
        lastSequence: 0,
        lastSnapshotSequence: 0,
        totalTransactions: 0,
        totalAccounts: 0,
      },
    };
  }

  // ============ Account Management ============

  createAccount(request: AccountCreateRequest): Account {
    const accountId = this.generateAccountId() as AccountId;
    const now = new Date();

    const account: Account = {
      id: accountId,
      organizationId: request.organizationId,
      ownerId: request.ownerId,
      type: request.type,
      currency: request.currency,
      status: 'PENDING_KYC',
      name: request.name,
      description: request.description,
      metadata: request.metadata ?? {},
      createdAt: now,
      updatedAt: now,
    };

    this.state.accounts.set(accountId, account);
    this.state.balances.set(accountId, {
      accountId,
      currency: request.currency,
      posted: '0',
      pending: '0',
      available: '0',
      holds: '0',
      updatedAt: now,
    });
    this.state.nonces.set(accountId, 0);
    this.state.ledgerMetadata.totalAccounts++;

    return account;
  }

  getAccount(accountId: AccountId): Account | undefined {
    return this.state.accounts.get(accountId);
  }

  updateAccount(accountId: AccountId, updates: Partial<Account>): Account | undefined {
    const account = this.state.accounts.get(accountId);
    if (!account) return undefined;

    const updated: Account = {
      ...account,
      ...updates,
      updatedAt: new Date(),
    };
    this.state.accounts.set(accountId, updated);
    return updated;
  }

  activateAccount(accountId: AccountId): Account | undefined {
    return this.updateAccount(accountId, { status: 'ACTIVE' });
  }

  freezeAccount(accountId: AccountId): Account | undefined {
    return this.updateAccount(accountId, { status: 'FROZEN' });
  }

  closeAccount(accountId: AccountId): Account | undefined {
    const account = this.state.accounts.get(accountId);
    if (!account) return undefined;

    const balance = this.state.balances.get(accountId);
    if (balance && (balance.posted !== '0' || balance.pending !== '0' || balance.holds !== '0')) {
      throw new Error('Cannot close account with non-zero balance');
    }

    return this.updateAccount(accountId, { status: 'CLOSED', closedAt: new Date() });
  }

  // ============ Balance Management ============

  getBalance(accountId: AccountId): Balance | undefined {
    return this.state.balances.get(accountId);
  }

  private updateBalance(
    accountId: AccountId,
    currency: Currency,
    postedDelta: Decimal = '0',
    pendingDelta: Decimal = '0',
    holdsDelta: Decimal = '0'
  ): Balance {
    let balance = this.state.balances.get(accountId);
    if (!balance) {
      balance = {
        accountId,
        currency,
        posted: '0',
        pending: '0',
        available: '0',
        holds: '0',
        updatedAt: new Date(),
      };
      this.state.balances.set(accountId, balance);
    }

    const newPosted = this.addDecimal(balance.posted, postedDelta);
    const newPending = this.addDecimal(balance.pending, pendingDelta);
    const newHolds = this.addDecimal(balance.holds, holdsDelta);
    const newAvailable = this.subtractDecimal(this.subtractDecimal(newPosted, newHolds), newPending);

    if (this.compareDecimal(newAvailable, '0') < 0) {
      throw new Error(`Insufficient available balance for account ${accountId}`);
    }

    const updated: Balance = {
      ...balance,
      posted: newPosted,
      pending: newPending,
      available: newAvailable,
      holds: newHolds,
      updatedAt: new Date(),
    };
    this.state.balances.set(accountId, updated);
    return updated;
  }

  // ============ Transaction Processing ============

  private getNextNonce(accountId: AccountId): number {
    const nonce = this.state.nonces.get(accountId) ?? 0;
    this.state.nonces.set(accountId, nonce + 1);
    return nonce;
  }

  applyTransfer(request: TransferRequest, identity?: { userId: string; orgId: string }): TransferResponse {
    // Validate accounts exist and are active
    const debitAccount = this.state.accounts.get(request.debitAccountId);
    const creditAccount = this.state.accounts.get(request.creditAccountId);

    if (!debitAccount || !creditAccount) {
      throw new Error('Account not found');
    }

    if (debitAccount.status !== 'ACTIVE' || creditAccount.status !== 'ACTIVE') {
      throw new Error('Account not active');
    }

    if (debitAccount.currency !== request.currency || creditAccount.currency !== request.currency) {
      throw new Error('Currency mismatch');
    }

    // Check idempotency
    const existingTx = Array.from(this.state.transactions.values()).find(
      (tx) => tx.idempotencyKey === request.idempotencyKey
    );
    if (existingTx) {
      return {
        transactionId: existingTx.id,
        status: existingTx.status,
        committedAt: existingTx.committedAt,
      };
    }

    // Check balance
    const debitBalance = this.state.balances.get(request.debitAccountId);
    if (!debitBalance || this.compareDecimal(debitBalance.available, request.amount) < 0) {
      throw new Error('Insufficient funds');
    }

    // Create transaction
    const txId = this.generateTxId() as TxId;
    const now = new Date();
    const debitNonce = this.getNextNonce(request.debitAccountId);
    const creditNonce = this.getNextNonce(request.creditAccountId);

    const transaction: Transaction = {
      id: txId,
      type: 'TRANSFER',
      status: 'COMMITTED',
      debitAccountId: request.debitAccountId,
      creditAccountId: request.creditAccountId,
      amount: request.amount,
      currency: request.currency,
      idempotencyKey: request.idempotencyKey,
      debitNonce,
      creditNonce,
      reference: request.reference,
      description: request.description,
      metadata: request.metadata ?? {},
      createdAt: now,
      committedAt: now,
    };

    // Apply balance changes atomically
    this.updateBalance(request.debitAccountId, request.currency, `-${request.amount}`, '0', '0');
    this.updateBalance(request.creditAccountId, request.currency, request.amount, '0', '0');

    // Create ledger entries
    const debitEntry: LedgerEntry = {
      id: this.generateEntryId(),
      transactionId: txId,
      accountId: request.debitAccountId,
      direction: 'DEBIT',
      amount: request.amount,
      currency: request.currency,
      balanceAfter: this.state.balances.get(request.debitAccountId)!.posted,
      description: request.description,
      createdAt: now,
    };

    const creditEntry: LedgerEntry = {
      id: this.generateEntryId(),
      transactionId: txId,
      accountId: request.creditAccountId,
      direction: 'CREDIT',
      amount: request.amount,
      currency: request.currency,
      balanceAfter: this.state.balances.get(request.creditAccountId)!.posted,
      description: request.description,
      createdAt: now,
    };

    // Store transaction
    this.state.transactions.set(txId, transaction);
    this.state.ledgerMetadata.lastSequence++;
    this.state.ledgerMetadata.totalTransactions++;

    return {
      transactionId: txId,
      status: 'COMMITTED',
      committedAt: now,
    };
  }

  applyDeposit(accountId: AccountId, amount: Decimal, currency: Currency, idempotencyKey: string, reference?: string): Transaction {
    const account = this.state.accounts.get(accountId);
    if (!account) throw new Error('Account not found');
    if (account.currency !== currency) throw new Error('Currency mismatch');
    if (account.status !== 'ACTIVE') throw new Error('Account not active');

    const existingTx = Array.from(this.state.transactions.values()).find(
      (tx) => tx.idempotencyKey === idempotencyKey
    );
    if (existingTx) return existingTx;

    const txId = this.generateTxId() as TxId;
    const now = new Date();
    const nonce = this.getNextNonce(accountId);

    const transaction: Transaction = {
      id: txId,
      type: 'DEPOSIT',
      status: 'COMMITTED',
      debitAccountId: 'LEDGER' as AccountId,
      creditAccountId: accountId,
      amount,
      currency,
      idempotencyKey,
      debitNonce: 0,
      creditNonce: nonce,
      reference,
      metadata: {},
      createdAt: now,
      committedAt: now,
    };

    this.updateBalance(accountId, currency, amount, '0', '0');

    const entry: LedgerEntry = {
      id: this.generateEntryId(),
      transactionId: txId,
      accountId,
      direction: 'CREDIT',
      amount,
      currency,
      balanceAfter: this.state.balances.get(accountId)!.posted,
      description: reference,
      createdAt: now,
    };

    this.state.transactions.set(txId, transaction);
    this.state.ledgerMetadata.lastSequence++;
    this.state.ledgerMetadata.totalTransactions++;

    return transaction;
  }

  applyWithdrawal(accountId: AccountId, amount: Decimal, currency: Currency, idempotencyKey: string, reference?: string): Transaction {
    const account = this.state.accounts.get(accountId);
    if (!account) throw new Error('Account not found');
    if (account.currency !== currency) throw new Error('Currency mismatch');
    if (account.status !== 'ACTIVE') throw new Error('Account not active');

    const balance = this.state.balances.get(accountId);
    if (!balance || this.compareDecimal(balance.available, amount) < 0) {
      throw new Error('Insufficient funds');
    }

    const existingTx = Array.from(this.state.transactions.values()).find(
      (tx) => tx.idempotencyKey === idempotencyKey
    );
    if (existingTx) return existingTx;

    const txId = this.generateTxId() as TxId;
    const now = new Date();
    const nonce = this.getNextNonce(accountId);

    const transaction: Transaction = {
      id: txId,
      type: 'WITHDRAWAL',
      status: 'COMMITTED',
      debitAccountId: accountId,
      creditAccountId: 'LEDGER' as AccountId,
      amount,
      currency,
      idempotencyKey,
      debitNonce: nonce,
      creditNonce: 0,
      reference,
      metadata: {},
      createdAt: now,
      committedAt: now,
    };

    this.updateBalance(accountId, currency, `-${amount}`, '0', '0');

    const entry: LedgerEntry = {
      id: this.generateEntryId(),
      transactionId: txId,
      accountId,
      direction: 'DEBIT',
      amount,
      currency,
      balanceAfter: this.state.balances.get(accountId)!.posted,
      description: reference,
      createdAt: now,
    };

    this.state.transactions.set(txId, transaction);
    this.state.ledgerMetadata.lastSequence++;
    this.state.ledgerMetadata.totalTransactions++;

    return transaction;
  }

  // ============ Queries ============

  getTransaction(txId: TxId): Transaction | undefined {
    return this.state.transactions.get(txId);
  }

  listTransactions(request: ListTransactionsRequest): ListTransactionsResponse {
    let transactions = Array.from(this.state.transactions.values());

    if (request.accountId) {
      transactions = transactions.filter(
        (tx) => tx.debitAccountId === request.accountId || tx.creditAccountId === request.accountId
      );
    }
    if (request.organizationId) {
      transactions = transactions.filter((tx) => {
        const debitAcc = this.state.accounts.get(tx.debitAccountId);
        const creditAcc = this.state.accounts.get(tx.creditAccountId);
        return debitAcc?.organizationId === request.organizationId || creditAcc?.organizationId === request.organizationId;
      });
    }
    if (request.type) {
      transactions = transactions.filter((tx) => tx.type === request.type);
    }
    if (request.status) {
      transactions = transactions.filter((tx) => tx.status === request.status);
    }
    if (request.currency) {
      transactions = transactions.filter((tx) => tx.currency === request.currency);
    }
    if (request.fromDate) {
      transactions = transactions.filter((tx) => tx.createdAt >= request.fromDate!);
    }
    if (request.toDate) {
      transactions = transactions.filter((tx) => tx.createdAt <= request.toDate!);
    }

    // Sort by createdAt desc
    transactions.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const limit = request.limit ?? 50;
    const cursorIndex = request.cursor ? parseInt(request.cursor, 10) : 0;
    const page = transactions.slice(cursorIndex, cursorIndex + limit);

    return {
      transactions: page,
      nextCursor: cursorIndex + page.length < transactions.length ? String(cursorIndex + page.length) : undefined,
      hasMore: cursorIndex + page.length < transactions.length,
    };
  }

  // ============ Snapshots ============

  createSnapshot(): LedgerState {
    return {
      accounts: new Map(this.state.accounts),
      transactions: new Map(this.state.transactions),
      balances: new Map(this.state.balances),
      nonces: new Map(this.state.nonces),
      ledgerMetadata: { ...this.state.ledgerMetadata },
    };
  }

  restoreSnapshot(snapshot: LedgerState): void {
    this.state = snapshot;
  }

  // ============ Utilities ============

  private generateAccountId(): string {
    return `acc_${this.randomULID()}`;
  }

  private generateTxId(): string {
    return `txn_${this.randomULID()}`;
  }

  private generateEntryId(): string {
    return this.randomULID();
  }

  private randomULID(): string {
    // Simplified ULID generation (timestamp + random)
    const timestamp = Date.now().toString(36).padStart(10, '0');
    const random = Math.random().toString(36).substring(2, 18).padStart(16, '0');
    return timestamp + random;
  }

  // Decimal operations (simplified - use proper decimal library in production)
  private addDecimal(a: Decimal, b: Decimal): Decimal {
    // Handle negative prefix
    const aNeg = a.startsWith('-');
    const bNeg = b.startsWith('-');
    const aAbs = aNeg ? a.slice(1) : a;
    const bAbs = bNeg ? b.slice(1) : b;

    if (aNeg === bNeg) {
      const sum = (BigInt(aAbs.replace('.', '')) + BigInt(bAbs.replace('.', ''))).toString();
      return (aNeg ? '-' : '') + this.formatDecimal(sum);
    }

    const aVal = BigInt(aAbs.replace('.', ''));
    const bVal = BigInt(bAbs.replace('.', ''));
    if (aVal >= bVal) {
      const diff = (aVal - bVal).toString();
      return (aNeg ? '-' : '') + this.formatDecimal(diff);
    } else {
      const diff = (bVal - aVal).toString();
      return (bNeg ? '-' : '') + this.formatDecimal(diff);
    }
  }

  private subtractDecimal(a: Decimal, b: Decimal): Decimal {
    return this.addDecimal(a, b.startsWith('-') ? b.slice(1) : `-${b}`);
  }

  private compareDecimal(a: Decimal, b: Decimal): number {
    const aNeg = a.startsWith('-');
    const bNeg = b.startsWith('-');
    if (aNeg && !bNeg) return -1;
    if (!aNeg && bNeg) return 1;
    const aAbs = aNeg ? a.slice(1) : a;
    const bAbs = bNeg ? b.slice(1) : b;
    const cmp = BigInt(aAbs.replace('.', '')) - BigInt(bAbs.replace('.', ''));
    return aNeg ? (cmp > 0 ? -1 : cmp < 0 ? 1 : 0) : (cmp > 0 ? 1 : cmp < 0 ? -1 : 0);
  }

  private formatDecimal(raw: string): string {
    // Pad to 18 decimal places
    const padded = raw.padStart(19, '0');
    const integer = padded.slice(0, -18) || '0';
    const fraction = padded.slice(-18).replace(/0+$/, '');
    return fraction ? `${integer}.${fraction}` : integer;
  }

  // ============ Getters ============

  getState(): Readonly<LedgerState> {
    return this.state;
  }

  getConfig(): LedgerConfig {
    return this.config;
  }

  getSequence(): number {
    return this.state.ledgerMetadata.lastSequence;
  }
}

// ============ Raft Integration Types ============

export interface RaftCommand {
  type: 'TRANSFER' | 'DEPOSIT' | 'WITHDRAWAL' | 'CREATE_ACCOUNT' | 'UPDATE_ACCOUNT';
  payload: TransferRequest | AccountCreateRequest | { accountId: AccountId; updates: Partial<Account> };
  idempotencyKey: string;
}

export interface RaftLogEntry {
  index: number;
  term: number;
  command: RaftCommand;
  timestamp: Date;
  result?: TransferResponse | Account | Transaction;
  error?: string;
}

export interface RaftSnapshot {
  lastIncludedIndex: number;
  lastIncludedTerm: number;
  state: LedgerState;
}

export interface ApplyResult {
  success: boolean;
  response?: TransferResponse | Account | Transaction;
  error?: string;
}