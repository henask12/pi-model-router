# Payment Ledger — Distributed Architecture

## Overview

A globally distributed, strongly consistent payment ledger built on **Raft consensus** with **deterministic state machines**. Designed for financial-grade correctness, horizontal scalability, and multi-region active-active deployment.

---

## System Topology

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           GLOBAL LOAD BALANCER                          │
│                         (GeoDNS + Health Checks)                        │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   REGION US-EAST │    │  REGION EU-WEST │    │ REGION AP-SOUTH │
│  (Primary DC)    │    │  (Secondary)    │    │  (Tertiary)     │
│                  │    │                 │    │                 │
│ ┌─────────────┐  │    │ ┌─────────────┐  │    │ ┌─────────────┐  │
│ │ Ledger Node │◄─┼────┼─►│ Ledger Node │◄─┼────┼─►│ Ledger Node │  │
│ │   (Raft)    │  │    │ │   (Raft)    │  │    │ │   (Raft)    │  │
│ └──────┬──────┘  │    │ └──────┬──────┘  │    │ └──────┬──────┘  │
│        │         │    │        │         │    │        │         │
│ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │
│ │  Auth GW    │  │    │ │  Auth GW    │  │    │ │  Auth GW    │  │
│ │  (Stateless)│  │    │ │  (Stateless)│  │    │ │  (Stateless)│  │
│ └─────────────┘  │    │ └─────────────┘  │    │ └─────────────┘  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

---

## Core Components

### 1. Ledger Nodes (State Machine Replication)

**Responsibilities:**
- Execute deterministic transaction state machine
- Maintain Raft log replication
- Serve read requests (linearizable or lease-based)
- Emit immutable audit events

**State Machine:**
```
State = {
  accounts: Map<AccountId, Account>,
  transactions: Map<TxId, Transaction>,
  balances: Map<AccountId, Balance>,
  nonces: Map<AccountId, Nonce>,
  metadata: LedgerMetadata
}
```

**Transitions:** `Apply(tx: Transaction) → Result`

### 2. Raft Consensus Layer

```
┌────────────────────────────────────────────┐
│              Raft Cluster (5 nodes)        │
│  ┌─────┐  ┌─────┐  ┌─────┐  ┌─────┐  ┌─────┐ │
│  │ N1  │  │ N2  │  │ N3  │  │ N4  │  │ N5  │ │
│  │ LDR │  │ FLR │  │ FLR │  │ FLR │  │ FLR │ │
│  └──┬──┘  └──┬──┘  └──┬──┘  └──┬──┘  └──┬──┘ │
│     └────────┴────────┴────────┴────────┘    │
│           Replicated Log (WAL)               │
└────────────────────────────────────────────┘
```

- **Cluster size:** 5 nodes per region (3 for quorum)
- **Leader lease:** 150ms renewable
- **Log compaction:** Snapshots every 10k entries
- **Cross-region:** Async replication with conflict-free merge (CRDT for metadata)

### 3. Transaction Pipeline

```
Client → Auth GW → Rate Limit → Validator → Sequencer → Raft → Executor → Indexer → Client
                │           │           │           │        │        │
                ▼           ▼           ▼           ▼        ▼        ▼
             JWT Check  Quota/      Schema/     Total     Replicate  Deterministic
                        Burst       Signature   Order      + Apply     State Update
                        Control     Check       (Leader)
```

**Stages:**
1. **Auth Gateway** — Verify JWT, extract identity, check scopes
2. **Rate Limiter** — Token bucket per identity (configurable tiers)
3. **Validator** — Schema, signatures, nonce, balance pre-check
4. **Sequencer** — Assign global sequence number (Raft leader)
5. **Replication** — Raft log append + quorum ack
6. **Execution** — Deterministic apply to state machine
7. **Indexing** — Async write to read replicas / search

### 4. Auth Gateway (Stateless)

```
┌────────────────────────────────────────────┐
│              Auth Gateway                  │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐    │
│  │ JWKS    │  │ Token   │  │ Scope   │    │
│  │ Cache   │  │ Verify  │  │ Check   │    │
│  └────┬────┘  └────┬────┘  └────┬────┘    │
│       └────────────┴────────────┘         │
│              │                            │
│              ▼                            │
│  ┌─────────────────────────┐              │
│  │  Policy Decision Point  │              │
│  │  (OPA / Cedar)          │              │
│  └─────────────────────────┘              │
└────────────────────────────────────────────┘
```

---

## Data Model

### Account
```typescript
interface Account {
  id: AccountId;           // ULID
  owner: IdentityRef;      // Link to auth/ identity
  type: AccountType;       // CHECKING | SAVINGS | ESCROW | LEDGER
  currency: Currency;      // ISO 4217
  status: AccountStatus;   // ACTIVE | FROZEN | CLOSED | PENDING_KYC
  createdAt: Timestamp;
  updatedAt: Timestamp;
  metadata: JSON;
}
```

### Transaction
```typescript
interface Transaction {
  id: TxId;                // ULID (globally unique, sortable)
  type: TxType;            // TRANSFER | DEPOSIT | WITHDRAWAL | FEE | REVERSAL
  status: TxStatus;        // PENDING | COMMITTED | FAILED | REVERTED
  debitAccount: AccountId;
  creditAccount: AccountId;
  amount: Decimal;         // Fixed-point, 18 decimals
  currency: Currency;
  idempotencyKey: string;  // Client-provided, unique per 24h
  nonce: number;           // Per-account sequence
  metadata: JSON;          // Reference, description, etc.
  createdAt: Timestamp;
  committedAt?: Timestamp;
  failureReason?: string;
}
```

### Balance (Materialized View)
```typescript
interface Balance {
  accountId: AccountId;
  available: Decimal;      // Posted - holds
  posted: Decimal;         // Committed transactions
  pending: Decimal;        // In-flight (authorized not settled)
  holds: Decimal;          // Authorization holds
  currency: Currency;
  updatedAt: Timestamp;
}
```

---

## Consistency Model

| Operation | Consistency | Latency Target |
|-----------|-------------|----------------|
| Transfer (same region) | Linearizable | <50ms p99 |
| Transfer (cross-region) | Sequential | <200ms p99 |
| Balance Read | Lease Read (bounded staleness 100ms) | <10ms p99 |
| Transaction History | Eventual (async index) | <500ms |
| Audit Log | Immutable, Linearizable | <100ms |

---

## Fault Tolerance

### Node Failure
- Follower: Catch up from leader on restart
- Leader: New election (typically <200ms)
- Quorum loss: Reject writes, serve stale reads with `StaleReadError`

### Region Failure
- DNS failover to healthy region (<30s)
- Async replication lag monitored; alert if >5s
- Manual promotion of replica to primary

### Network Partition
- Majority partition continues; minority rejects writes
- Client SDK implements retry with exponential backoff + jitter
- Idempotency keys prevent duplicate execution

---

## Scaling Strategy

### Horizontal (Sharding)
```
Shard Key = hash(AccountId) % N_SHARDS
```
- Each shard = independent Raft cluster (5 nodes)
- Cross-shard transactions: 2PC with saga compensation
- Target: 10k TPS per shard

### Vertical (Read Replicas)
- Async followers for read scaling
- Materialized views for common queries
- CDC → Kafka → Elasticsearch / ClickHouse

---

## Security

### Encryption
- **In transit:** mTLS (SPIFFE/SPIRE) between all services
- **At rest:** AES-256-GCM per-shard keys, rotated quarterly
- **Field-level:** PII encrypted with separate DEKs

### Audit
- All mutations → Append-only audit log (WORM storage)
- Tamper-evident: Hash chain + periodic notarization
- Retention: 7 years minimum (configurable per jurisdiction)

### Compliance
- PCI-DSS Level 1 architecture
- GDPR: Right to erasure via crypto-shredding (key deletion)
- SOX: Immutable ledger + change control

---

## Observability

### Metrics (Prometheus)
- `ledger_tx_total{type,status,region}`
- `ledger_tx_latency_seconds{quantile}`
- `raft_leader_changes_total`
- `raft_replication_lag_seconds`
- `auth_gateway_requests_total{result}`

### Tracing (OpenTelemetry)
- W3C TraceContext propagation
- Span per pipeline stage
- Sampling: 100% errors, 10% success

### Alerting
- Replication lag >5s → Page
- Leader election >2/min → Page
- Error rate >0.1% → Page
- Disk usage >80% → Ticket

---

## Deployment

### Infrastructure
- **Kubernetes:** EKS/GKE/AKS with cluster autoscaler
- **Storage:** Local NVMe for WAL, EBS for snapshots
- **Network:** VPC peering + Transit Gateway for cross-region
- **Secrets:** Vault / AWS Secrets Manager

### CI/CD
- ArgoCD GitOps
- Canary: 5% → 25% → 100% over 30min
- Rollback: Automatic on error rate spike

---

## API Contracts

### Transfer
```http
POST /v1/transfers
Idempotency-Key: <ulid>
Authorization: Bearer <jwt>

{
  "debitAccount": "acc_...",
  "creditAccount": "acc_...",
  "amount": "100.00",
  "currency": "USD",
  "metadata": { "reference": "invoice-123" }
}

Response: 202 Accepted
{
  "transactionId": "txn_...",
  "status": "PENDING"
}
```

### Balance
```http
GET /v1/accounts/{id}/balance
Authorization: Bearer <jwt>

Response: 200 OK
{
  "accountId": "acc_...",
  "available": "950.00",
  "posted": "1000.00",
  "pending": "50.00",
  "currency": "USD",
  "asOf": "2024-01-15T10:30:00Z"
}
```

---

## Future Extensions

- **Smart Contracts:** WASM runtime for programmable money
- **L2 Settlement:** Batch proofs to Ethereum / Solana
- **Cross-Currency:** On-chain FX oracle integration
- **Confidential Transfers:** ZK-SNARKs for amount privacy