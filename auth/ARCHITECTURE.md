# Auth Service — Distributed Architecture

## Overview

Zero-trust authentication and authorization platform built on **OIDC/OAuth 2.1** with **distributed policy evaluation**. Supports workforce (SSO, MFA) and customer (passkeys, social) identities with fine-grained authorization (ReBAC/Zanzibar-style).

---

## System Topology

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         GLOBAL TRAFFIC MANAGER                          │
└────────────────────────────────┬────────────────────────────────────────┘
                                 │
         ┌───────────────────────┼───────────────────────┐
         ▼                       ▼                       ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   REGION US-EAST │    │  REGION EU-WEST │    │ REGION AP-SOUTH │
│                  │    │                 │    │                 │
│ ┌─────────────┐  │    │ ┌─────────────┐  │    │ ┌─────────────┐  │
│ │ Auth API    │  │    │ │ Auth API    │  │    │ │ Auth API    │  │
│ │ (Stateless) │  │    │ │ (Stateless) │  │    │ │ (Stateless) │  │
│ └──────┬──────┘  │    │ └──────┬──────┘  │    │ └──────┬──────┘  │
│        │         │    │        │         │    │        │         │
│ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │
│ │  Token Svc  │  │    │ │  Token Svc  │  │    │ │  Token Svc  │  │
│ │  (Sign/Val) │  │    │ │  (Sign/Val) │  │    │ │  (Sign/Val) │  │
│ └──────┬──────┘  │    │ └──────┬──────┘  │    │ └──────┬──────┘  │
│        │         │    │        │         │    │        │         │
│ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │
│ │  Policy DP  │◄─┼────┼─►│ Policy DP   │◄─┼────┼─►│ Policy DP   │  │
│ │  (OPA/Cedar)│  │    │ │  (OPA/Cedar)│  │    │ │  (OPA/Cedar)│  │
│ └──────┬──────┘  │    │ └──────┬──────┘  │    │ └──────┬──────┘  │
│        │         │    │        │         │    │        │         │
│ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │    │ ┌──────▼──────┐  │
│ │  Identity   │  │    │ │  Identity   │  │    │ │  Identity   │  │
│ │  Store      │  │    │ │  Store      │  │    │ │  Store      │  │
│ │  (Cockroach)│  │    │ │  (Cockroach)│  │    │ │  (Cockroach)│  │
│ └─────────────┘  │    │ └─────────────┘  │    │ └─────────────┘  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

---

## Core Components

### 1. Auth API Gateway (Stateless)

**Endpoints:**
- `POST /oauth/authorize` — OIDC authorization code flow
- `POST /oauth/token` — Token exchange (auth code, refresh, client creds)
- `POST /oauth/revoke` — Token revocation (RFC 7009)
- `POST /oauth/introspect` — Token introspection (RFC 7662)
- `GET /.well-known/jwks.json` — Public key discovery
- `GET /.well-known/openid-configuration` — OIDC discovery

**Request Flow:**
```
Request → Rate Limit → Signature Check → Route to Handler
                                    │
                    ┌───────────────┼───────────────┐
                    ▼               ▼               ▼
              User Login        Token Issue      Token Validate
                    │               │               │
                    ▼               ▼               ▼
              Credential      Sign JWT        Verify JWT +
              Verification    + Store         Check Policy
                    │               │               │
                    └───────────────┼───────────────┘
                                    ▼
                              Response
```

### 2. Token Service

**Responsibilities:**
- JWT signing (RS256/ES256) with key rotation
- Token validation (signature, expiry, audience, issuer)
- Refresh token rotation with reuse detection
- Token binding (DPoP, mTLS)

**Key Management:**
```
┌────────────────────────────────────────┐
│           Key Hierarchy                │
│                                        │
│   Root KMS (Cloud HSM)                 │
│        │                               │
│        ▼                               │
│   Key Encryption Key (KEK)             │
│        │                               │
│        ▼                               │
│   Data Encryption Keys (per region)    │
│        │                               │
│        ▼                               │
│   Signing Keys (RS256, rotated 90d)    │
└────────────────────────────────────────┘
```

- **Active keys:** 2 (current + next for rotation overlap)
- **Rotation:** Automated via KMS schedule + JWKS update
- **Emergency revocation:** Push to revocation list (Bloom filter)

### 3. Identity Store

**Database:** CockroachDB (multi-region, strong consistency)

**Schema:**
```sql
-- Users (human identities)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id STRING,           -- SSO subject, social provider ID
  email STRING UNIQUE,
  email_verified BOOL DEFAULT false,
  phone STRING,
  phone_verified BOOL DEFAULT false,
  display_name STRING,
  status USER_STATUS DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  metadata JSONB
);

-- Credentials (WebAuthn, passwords, TOTP)
CREATE TABLE credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  type CRED_TYPE,               -- PASSKEY | PASSWORD | TOTP | RECOVERY_CODE
  public_key BYTES,             -- For passkeys
  password_hash BYTES,          -- Argon2id
  totp_secret BYTES,            -- Encrypted
  aaguid STRING,                -- Authenticator attestation
  sign_count INT DEFAULT 0,     -- Passkey counter
  registered_at TIMESTAMPTZ DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  metadata JSONB
);

-- Sessions (refresh tokens, device tracking)
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  device_id STRING,
  device_name STRING,
  ip STRING,
  user_agent STRING,
  refresh_token_hash BYTES,     -- SHA-256
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Organizations (B2B)
CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name STRING,
  slug STRING UNIQUE,
  status ORG_STATUS DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Memberships (RBAC + ReBAC)
CREATE TABLE memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  organization_id UUID REFERENCES organizations(id),
  roles STRING[],               -- ['admin', 'billing']
  attributes JSONB,             -- Custom attributes for ABAC
  created_at TIMESTAMPTZ DEFAULT now()
);

-- OAuth Clients
CREATE TABLE oauth_clients (
  id STRING PRIMARY KEY,        -- Client ID
  secret_hash BYTES,            -- Argon2id
  name STRING,
  redirect_uris STRING[],
  grant_types STRING[],
  scopes STRING[],
  token_endpoint_auth_method STRING,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### 4. Policy Decision Point (PDP)

**Engine:** OPA (Rego) + Cedar (AWS) for hybrid evaluation

**Architecture:**
```
┌────────────────────────────────────────┐
│           Policy Evaluation            │
│                                        │
│  Request → Partial Evaluation → Cache  │
│              (Context)                  │
│                                        │
│  ┌────────────────────────────────┐    │
│  │  Policy Bundle (OPA)           │    │
│  │  - Base policies (Rego)        │    │
│  │  - Data: users, roles, orgs    │    │
│  └────────────────────────────────┘    │
│                                        │
│  ┌────────────────────────────────┐    │
│  │  Cedar Schema + Policies       │    │
│  │  - Entity types                │    │
│  │  - Action definitions          │    │
│  │  - Policies (static + template)│    │
│  └────────────────────────────────┘    │
└────────────────────────────────────────┘
```

**Policy Model (Cedar):**
```cedar
// Entity Types
entity User {
  uid: String,
  email: String,
  groups: Set<Group>,
  attributes: Map<String, String>
}

entity Organization {
  oid: String,
  name: String
}

entity Resource {
  rid: String,
  type: String,
  owner: Organization,
  parent?: Resource
}

// Actions
action "read" appliesTo { principal: User, resource: Resource };
action "write" appliesTo { principal: User, resource: Resource };
action "delete" appliesTo { principal: User, resource: Resource };
action "manage_members" appliesTo { principal: User, resource: Organization };

// Policies
permit (
  principal: User,
  action: Action,
  resource: Resource
) when {
  principal.groups.contains(Group::"admin") &&
  resource.owner == principal.organizations[0]
};

forbid (
  principal: User,
  action: Action,
  resource: Resource
) when {
  principal.status == "SUSPENDED"
};
```

---

## Authentication Flows

### 1. Authorization Code Flow (PKCE)
```
User Agent                    Auth Server                    Resource Server
    │                            │                              │
    ├─ GET /authorize?           │                              │
    │   client_id,               │                              │
    │   redirect_uri,            │                              │
    │   scope,                   │                              │
    │   code_challenge,          │                              │
    │   state ──────────────────►│                              │
    │                            │                              │
    │  ◄─── Login/Consent UI ────┤                              │
    │                            │                              │
    ├─ POST /authorize (creds) ──►│                              │
    │                            │                              │
    │  ◄─── 302 redirect?code ───┤                              │
    │                            │                              │
    ├─ GET redirect_uri?code ────┤                              │
    │                            │                              │
    ├─ POST /token               │                              │
    │   code,                    │                              │
    │   code_verifier ──────────►│                              │
    │                            │                              │
    │  ◄─── access_token,        │                              │
    │      refresh_token,        │                              │
    │      id_token ─────────────┤                              │
    │                            │                              │
    ├─ GET /resource             │                              │
    │   Authorization: Bearer ───►│                              │
    │                            │                              │
```

### 2. Client Credentials (Machine-to-Machine)
```
Client                        Auth Server                    API
  │                            │                              │
  ├─ POST /token               │                              │
  │   grant_type=client_credentials      │
  │   client_assertion (JWT) ───►│                              │
  │                            │                              │
  │  ◄─── access_token ────────┤                              │
  │                            │                              │
  ├─ GET /api                  │                              │
  │   Authorization: Bearer ───►│                              │
  │                            │                              │
```

### 3. Passkey Registration (WebAuthn)
```
User                        Auth Server                    Relying Party
  │                            │                              │
  ├─ POST /passkey/register/start    │
  │   (user handle) ───────────────►│                              │
  │                            │                              │
  │  ◄─── challenge, rp, user ───┤                              │
  │                            │                              │
  │  ◄─── navigator.credentials.create() (browser)            │
  │                            │                              │
  ├─ POST /passkey/register/finish   │
  │   attestation object ─────────►│                              │
  │                            │                              │
  │  ◄─── verified ──────────────┤                              │
  │                            │                              │
```

---

## Authorization Model

### Hybrid RBAC + ReBAC + ABAC

| Model | Use Case | Evaluation |
|-------|----------|------------|
| **RBAC** | Coarse roles (admin, viewer) | OPA Rego (fast, cached) |
| **ReBAC** | Resource hierarchies, sharing | Cedar (graph traversal) |
| **ABAC** | Context-aware (time, IP, risk) | OPA + external data |

### Permission Resolution
```
CheckPermission(user, action, resource)
    │
    ├─► Cache Lookup (Redis, 5s TTL)
    │
    ├─► RBAC Check (roles → permissions)
    │
    ├─► ReBAC Check (resource graph → relations)
    │
    ├─► ABAC Check (context → policy)
    │
    └─► Decision: ALLOW | DENY | CHALLENGE (MFA)
```

---

## Multi-Factor Authentication

### Supported Factors
| Factor | Type | Assurance |
|--------|------|-----------|
| Passkey (WebAuthn) | Possession + Biometric/PIN | AAL3 |
| TOTP (Authenticator) | Possession | AAL2 |
| SMS/Email OTP | Possession (weak) | AAL1 |
| Recovery Codes | Knowledge (backup) | AAL1 |
| Device Trust | Possession + Context | AAL2 |

### Step-Up Authentication
```
Initial Request (AAL1)
       │
       ▼
Policy Requires AAL2
       │
       ▼
Return 403 + WWW-Authenticate: step-up; factors=passkey,totp
       │
       ▼
Client Re-authenticates with Stronger Factor
       │
       ▼
New Token with acr=AAL2 Claim
```

---

## Token Formats

### Access Token (JWT)
```json
{
  "iss": "https://auth.example.com",
  "sub": "user_abc123",
  "aud": ["api.payments.example.com"],
  "exp": 1705315200,
  "iat": 1705311600,
  "jti": "token_xyz789",
  "scope": "payments:read payments:write",
  "client_id": "client_123",
  "org_id": "org_456",
  "roles": ["admin", "billing"],
  "permissions": ["payments:transfer", "accounts:read"],
  "acr": "AAL2",
  "amr": ["pwd", "webauthn"],
  "cnf": { "jkt": "sha256_thumbprint" }
}
```

### ID Token (OIDC)
```json
{
  "iss": "https://auth.example.com",
  "sub": "user_abc123",
  "aud": "client_123",
  "exp": 1705315200,
  "iat": 1705311600,
  "auth_time": 1705311500,
  "nonce": "client_nonce",
  "email": "user@example.com",
  "email_verified": true,
  "name": "John Doe",
  "preferred_username": "johndoe",
  "updated_at": 1705200000
}
```

### Refresh Token
- Opaque, 256-bit random
- Stored as Argon2id hash
- Rotated on each use (reuse = revoke all)
- Bound to device fingerprint + IP subnet

---

## Security Controls

### Rate Limiting
| Endpoint | Limit | Window | Key |
|----------|-------|--------|-----|
| `/authorize` | 100 | 1min | IP + client_id |
| `/token` | 50 | 1min | IP + client_id |
| `/passkey/*` | 20 | 1min | IP + user_id |
| Password auth | 5 | 15min | IP + email |

### Attack Mitigations
- **Credential stuffing:** Breached password check (HIBP API), device fingerprinting
- **Token replay:** DPoP / mTLS binding, short expiry (15min)
- **Refresh token theft:** Rotation + reuse detection + device binding
- **Session fixation:** New session ID on privilege change

### Audit Logging
```json
{
  "event": "auth.token.issued",
  "timestamp": "2024-01-15T10:30:00.123Z",
  "actor": { "type": "user", "id": "user_abc123" },
  "client": { "id": "client_123", "ip": "203.0.113.1" },
  "token": { "jti": "token_xyz789", "scope": "payments:read" },
  "auth_method": "webauthn",
  "acr": "AAL2",
  "risk_score": 0.05
}
```

---

## Observability

### Metrics
- `auth_requests_total{endpoint, result, region}`
- `auth_latency_seconds{endpoint, quantile}`
- `auth_active_sessions{region}`
- `auth_mfa_challenges_total{factor, result}`
- `auth_password_breached_total`
- `policy_evaluation_duration_seconds`

### Distributed Tracing
- Trace context propagated through all hops
- PDP evaluation as child span
- Database queries instrumented

---

## Deployment

### Kubernetes Resources
```yaml
# Auth API Deployment (per region)
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-api
spec:
  replicas: 6  # 2 per AZ
  template:
    spec:
      containers:
      - name: auth-api
        image: auth-api:v1.2.3
        resources:
          requests: { cpu: "500m", memory: "512Mi" }
          limits: { cpu: "2000m", memory: "2Gi" }
        env:
        - name: COCKROACH_DSN
          valueFrom: { secretKeyRef: { name: cockroach, key: dsn } }
        - name: REDIS_URL
          valueFrom: { secretKeyRef: { name: redis, key: url } }
        - name: KMS_KEY_ARN
          valueFrom: { secretKeyRef: { name: kms, key: arn } }
```

### Multi-Region DNS
- **Primary:** `auth.example.com` → Region A (weighted 60%)
- **Secondary:** `auth.example.com` → Region B (weighted 40%)
- **Failover:** Health check `/healthz` → remove on 3 failures

---

## API Contracts

### Token Introspection
```http
POST /oauth/introspect
Authorization: Basic <client_credentials>
Content-Type: application/x-www-form-urlencoded

token=<access_token>&token_type_hint=access_token

Response: 200 OK
{
  "active": true,
  "scope": "payments:read payments:write",
  "client_id": "client_123",
  "username": "user@example.com",
  "token_type": "Bearer",
  "exp": 1705315200,
  "iat": 1705311600,
  "sub": "user_abc123",
  "aud": ["api.payments.example.com"],
  "org_id": "org_456",
  "permissions": ["payments:transfer"]
}
```

### JWKS
```http
GET /.well-known/jwks.json

Response: 200 OK
{
  "keys": [
    {
      "kty": "RSA",
      "use": "sig",
      "kid": "key_2024_01",
      "alg": "RS256",
      "n": "base64url...",
      "e": "AQAB"
    }
  ]
}
```

---

## Integration with Payments Ledger

### Auth Gateway → Payments
```
Payment Request
       │
       ▼
┌──────────────────┐
│  Auth Gateway    │
│  (payments/)     │
└────────┬─────────┘
         │
         ├─► Validate JWT (local JWKS cache)
         ├─► Check scope: payments:transfer
         ├─► Extract: sub, org_id, permissions
         ├─► Policy Check: Can transfer $X from Account Y?
         │
         ▼
    ALLOW / DENY
         │
         ▼
   Forward to Ledger with
   X-Identity: {sub, org_id, permissions}
```

### Shared Contracts
```typescript
// Shared types (published as npm package @company/auth-types)
interface PaymentIdentity {
  userId: string;
  organizationId: string;
  permissions: PaymentPermission[];
  authenticationLevel: 'AAL1' | 'AAL2' | 'AAL3';
  riskScore: number;  // 0.0 - 1.0
}

type PaymentPermission =
  | 'payments:transfer:own'
  | 'payments:transfer:any'
  | 'payments:read:own'
  | 'payments:read:any'
  | 'accounts:create'
  | 'accounts:close';
```

---

## Future Extensions

- **Fine-Grained Admin:** Delegated administration with resource-scoped roles
- **Identity Providers:** SAML 2.0, OIDC federation (Okta, Entra ID, Google)
- **Risk Engine:** ML-based anomaly detection (impossible travel, velocity)
- **Verifiable Credentials:** W3C VC issuance/verification
- **Zero-Knowledge Proofs:** Anonymous credential presentation