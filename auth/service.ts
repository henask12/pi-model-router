/**
 * Auth Service — Core Authentication & Authorization
 * Stateless API gateway with distributed policy evaluation
 */

import {
  User,
  UserId,
  Credential,
  CredentialId,
  CredentialType,
  Session,
  SessionId,
  Organization,
  OrganizationId,
  Membership,
  OAuthClient,
  ClientId,
  AccessTokenClaims,
  IDTokenClaims,
  RefreshToken,
  TokenResponse,
  IntrospectionResponse,
  JWKS,
  JWK,
  AuthorizationRequest,
  TokenRequest,
  RevocationRequest,
  PasskeyRegistrationStartRequest,
  PasskeyRegistrationStartResponse,
  PasskeyRegistrationFinishRequest,
  PasskeyAuthenticationStartRequest,
  PasskeyAuthenticationStartResponse,
  PasskeyAuthenticationFinishRequest,
  PolicyDecisionRequest,
  PolicyDecisionResponse,
  AuthContext,
  PaymentIdentity,
  PaymentPermission,
  AuthMethod,
  AAL,
  GrantType,
} from './types';

export interface AuthConfig {
  issuer: string;
  jwksUri: string;
  accessTokenTtl: number;        // seconds
  refreshTokenTtl: number;       // seconds
  idTokenTtl: number;            // seconds
  authCodeTtl: number;           // seconds
  passkeyChallengeTtl: number;   // seconds
  rateLimit: {
    authorize: { max: number; windowMs: number };
    token: { max: number; windowMs: number };
    passkey: { max: number; windowMs: number };
    password: { max: number; windowMs: number };
  };
  password: {
    minLength: number;
    requireUppercase: boolean;
    requireLowercase: boolean;
    requireNumber: boolean;
    requireSymbol: boolean;
    breachedCheck: boolean;
  };
  mfa: {
    requiredForAAL2: AuthMethod[];
    requiredForAAL3: AuthMethod[];
  };
  keys: {
    signingKeyId: string;
    signingAlgorithm: 'RS256' | 'ES256';
    rotationIntervalDays: number;
  };
}

export interface Storage {
  // Users
  createUser(user: User): Promise<User>;
  getUserById(id: UserId): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  getUserByExternalId(externalId: string): Promise<User | null>;
  updateUser(id: UserId, updates: Partial<User>): Promise<User | null>;
  deleteUser(id: UserId): Promise<boolean>;

  // Credentials
  createCredential(cred: Credential): Promise<Credential>;
  getCredential(id: CredentialId): Promise<Credential | null>;
  getCredentialsByUser(userId: UserId): Promise<Credential[]>;
  getPasskeysByUser(userId: UserId): Promise<Credential[]>;
  updateCredential(id: CredentialId, updates: Partial<Credential>): Promise<Credential | null>;
  deleteCredential(id: CredentialId): Promise<boolean>;

  // Sessions
  createSession(session: Session): Promise<Session>;
  getSession(id: SessionId): Promise<Session | null>;
  getSessionsByUser(userId: UserId): Promise<Session[]>;
  revokeSession(id: SessionId): Promise<boolean>;
  revokeAllUserSessions(userId: UserId): Promise<number>;

  // Organizations
  createOrganization(org: Organization): Promise<Organization>;
  getOrganization(id: OrganizationId): Promise<Organization | null>;
  getOrganizationBySlug(slug: string): Promise<Organization | null>;
  updateOrganization(id: OrganizationId, updates: Partial<Organization>): Promise<Organization | null>;

  // Memberships
  createMembership(membership: Membership): Promise<Membership>;
  getMembership(userId: UserId, orgId: OrganizationId): Promise<Membership | null>;
  getMembershipsByUser(userId: UserId): Promise<Membership[]>;
  getMembershipsByOrg(orgId: OrganizationId): Promise<Membership[]>;
  updateMembership(userId: UserId, orgId: OrganizationId, updates: Partial<Membership>): Promise<Membership | null>;
  deleteMembership(userId: UserId, orgId: OrganizationId): Promise<boolean>;

  // OAuth Clients
  createClient(client: OAuthClient): Promise<OAuthClient>;
  getClient(id: ClientId): Promise<OAuthClient | null>;
  updateClient(id: ClientId, updates: Partial<OAuthClient>): Promise<OAuthClient | null>;

  // Refresh Tokens
  createRefreshToken(token: RefreshToken): Promise<RefreshToken>;
  getRefreshToken(id: string): Promise<RefreshToken | null>;
  getRefreshTokenByHash(hash: Uint8Array): Promise<RefreshToken | null>;
  revokeRefreshToken(id: string): Promise<boolean>;
  revokeAllUserRefreshTokens(userId: UserId): Promise<number>;

  // Authorization Codes
  createAuthCode(code: string, data: { clientId: ClientId; userId: UserId; redirectUri: string; scope: string; codeChallenge?: string; codeChallengeMethod?: string; nonce?: string; expiresAt: Date }): Promise<void>;
  consumeAuthCode(code: string): Promise<{ clientId: ClientId; userId: UserId; redirectUri: string; scope: string; codeChallenge?: string; nonce?: string } | null>;

  // Passkey Challenges
  storePasskeyChallenge(userId: UserId, challenge: string, type: 'registration' | 'authentication', expiresAt: Date): Promise<void>;
  consumePasskeyChallenge(userId: UserId, type: 'registration' | 'authentication'): Promise<string | null>;
}

export class AuthService {
  private config: AuthConfig;
  private storage: Storage;
  private signingKey: CryptoKeyPair | null = null;
  private jwksCache: JWKS | null = null;

  constructor(config: AuthConfig, storage: Storage) {
    this.config = config;
    this.storage = storage;
  }

  async initialize(): Promise<void> {
    await this.generateSigningKeys();
    this.buildJWKSCache();
  }

  // ============ Key Management ============

  private async generateSigningKeys(): Promise<void> {
    // In production, load from KMS/HSM
    const algorithm = this.config.keys.signingAlgorithm === 'RS256'
      ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
      : { name: 'ECDSA', namedCurve: 'P-256' };

    this.signingKey = await crypto.subtle.generateKey(
      algorithm,
      true,
      ['sign', 'verify']
    );
  }

  private buildJWKSCache(): void {
    if (!this.signingKey) return;

    const publicKey = await crypto.subtle.exportKey('jwk', this.signingKey.publicKey);
    const kid = this.config.keys.signingKeyId;

    this.jwksCache = {
      keys: [{
        kty: publicKey.kty!,
        use: 'sig',
        kid,
        alg: this.config.keys.signingAlgorithm,
        n: publicKey.n,
        e: publicKey.e,
        crv: publicKey.crv,
        x: publicKey.x,
        y: publicKey.y,
      }],
    };
  }

  getJWKS(): JWKS {
    return this.jwksCache ?? { keys: [] };
  }

  // ============ Token Operations ============

  async issueTokens(
    userId: UserId,
    clientId: ClientId,
    scope: string,
    authMethod: AuthMethod,
    aal: AAL,
    organizationId?: OrganizationId,
    roles?: string[],
    permissions?: string[],
    nonce?: string
  ): Promise<TokenResponse> {
    const now = Math.floor(Date.now() / 1000);
    const accessTokenExp = now + this.config.accessTokenTtl;
    const refreshTokenExp = now + this.config.refreshTokenTtl;
    const idTokenExp = now + this.config.idTokenTtl;

    const jti = this.generateTokenId();
    const accessToken = await this.signJWT({
      iss: this.config.issuer,
      sub: userId,
      aud: [clientId, 'api.payments.example.com'], // Include payments API audience
      exp: accessTokenExp,
      iat: now,
      jti,
      scope,
      client_id: clientId,
      org_id: organizationId,
      roles,
      permissions,
      acr: aal,
      amr: [authMethod],
    } as AccessTokenClaims);

    const refreshToken = this.generateRefreshToken();
    const refreshTokenHash = await this.hashToken(refreshToken);

    await this.storage.createRefreshToken({
      id: this.generateTokenId(),
      userId,
      clientId,
      deviceId: `dev_${this.randomString(16)}`,
      scope,
      expiresAt: new Date(refreshTokenExp * 1000),
    });

    let idToken: string | undefined;
    if (scope.includes('openid')) {
      idToken = await this.signJWT({
        iss: this.config.issuer,
        sub: userId,
        aud: clientId,
        exp: idTokenExp,
        iat: now,
        auth_time: now,
        nonce,
        email: (await this.storage.getUserById(userId))?.email,
        email_verified: true,
        org_id: organizationId,
        roles,
      } as IDTokenClaims);
    }

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: this.config.accessTokenTtl,
      refresh_token: refreshToken,
      scope,
      id_token: idToken,
    };
  }

  async validateAccessToken(token: string): Promise<AccessTokenClaims | null> {
    try {
      const claims = await this.verifyJWT(token) as AccessTokenClaims;

      // Check expiration
      if (claims.exp * 1000 < Date.now()) {
        return null;
      }

      // Check issuer
      if (claims.iss !== this.config.issuer) {
        return null;
      }

      // Check audience (at least one valid)
      const validAudiences = ['api.payments.example.com', 'api.auth.example.com'];
      if (!claims.aud.some(aud => validAudiences.includes(aud))) {
        return null;
      }

      return claims;
    } catch {
      return null;
    }
  }

  async introspectToken(token: string, clientId: ClientId): Promise<IntrospectionResponse> {
    const claims = await this.validateAccessToken(token);
    if (!claims) {
      return { active: false };
    }

    // Verify client is allowed to introspect this token
    if (claims.client_id !== clientId) {
      return { active: false };
    }

    return {
      active: true,
      scope: claims.scope,
      client_id: claims.client_id,
      username: (await this.storage.getUserById(claims.sub))?.email,
      token_type: 'Bearer',
      exp: claims.exp,
      iat: claims.iat,
      sub: claims.sub,
      aud: claims.aud,
      org_id: claims.org_id,
      permissions: claims.permissions,
      acr: claims.acr,
    };
  }

  async revokeToken(request: RevocationRequest, clientId: ClientId): Promise<void> {
    const tokenHash = await this.hashToken(request.token);
    const refreshToken = await this.storage.getRefreshTokenByHash(tokenHash);

    if (refreshToken && refreshToken.clientId === clientId) {
      await this.storage.revokeRefreshToken(refreshToken.id);
    }
    // Access tokens are short-lived; revocation is handled by short TTL
  }

  // ============ Authorization Code Flow ============

  async createAuthorizationCode(
    userId: UserId,
    clientId: ClientId,
    redirectUri: string,
    scope: string,
    codeChallenge?: string,
    codeChallengeMethod?: string,
    nonce?: string
  ): Promise<string> {
    const code = this.generateAuthCode();
    const expiresAt = new Date(Date.now() + this.config.authCodeTtl * 1000);

    await this.storage.createAuthCode(code, {
      clientId,
      userId,
      redirectUri,
      scope,
      codeChallenge,
      codeChallengeMethod,
      nonce,
      expiresAt,
    });

    return code;
  }

  async exchangeAuthorizationCode(
    code: string,
    clientId: ClientId,
    redirectUri: string,
    codeVerifier?: string
  ): Promise<TokenResponse | null> {
    const authCodeData = await this.storage.consumeAuthCode(code);
    if (!authCodeData) return null;

    if (authCodeData.clientId !== clientId) return null;
    if (authCodeData.redirectUri !== redirectUri) return null;

    // Verify PKCE
    if (authCodeData.codeChallenge) {
      if (!codeVerifier) return null;
      const computedChallenge = await this.computePKCEChallenge(codeVerifier, authCodeData.codeChallengeMethod || 'S256');
      if (computedChallenge !== authCodeData.codeChallenge) return null;
    }

    const user = await this.storage.getUserById(authCodeData.userId);
    if (!user || user.status !== 'ACTIVE') return null;

    const memberships = await this.storage.getMembershipsByUser(user.id);
    const primaryOrg = memberships[0]?.organizationId;
    const roles = primaryOrg ? (await this.storage.getMembership(user.id, primaryOrg))?.roles : [];

    return this.issueTokens(
      user.id,
      clientId,
      authCodeData.scope,
      'password', // Would be actual auth method
      'AAL1',
      primaryOrg,
      roles,
      undefined,
      authCodeData.nonce
    );
  }

  // ============ Client Credentials Flow ============

  async clientCredentialsGrant(
    clientId: ClientId,
    scope: string
  ): Promise<TokenResponse | null> {
    const client = await this.storage.getClient(clientId);
    if (!client) return null;

    if (!client.grantTypes.includes('client_credentials')) return null;

    // Verify requested scopes are allowed
    const requestedScopes = scope.split(' ');
    const allowedScopes = client.scopes;
    if (!requestedScopes.every(s => allowedScopes.includes(s))) return null;

    return this.issueTokens(
      `service_${clientId}` as UserId,
      clientId,
      scope,
      'client_credentials',
      'AAL1',
      undefined,
      [],
      requestedScopes
    );
  }

  // ============ Refresh Token Flow ============

  async refreshAccessToken(
    refreshToken: string,
    clientId: ClientId
  ): Promise<TokenResponse | null> {
    const tokenHash = await this.hashToken(refreshToken);
    const storedToken = await this.storage.getRefreshTokenByHash(tokenHash);

    if (!storedToken) return null;
    if (storedToken.clientId !== clientId) return null;
    if (storedToken.revokedAt) return null;
    if (storedToken.expiresAt < new Date()) return null;

    // Rotate refresh token
    await this.storage.revokeRefreshToken(storedToken.id);

    const user = await this.storage.getUserById(storedToken.userId);
    if (!user || user.status !== 'ACTIVE') return null;

    const newRefreshToken = this.generateRefreshToken();
    const newRefreshTokenHash = await this.hashToken(newRefreshToken);

    await this.storage.createRefreshToken({
      id: this.generateTokenId(),
      userId: storedToken.userId,
      clientId,
      deviceId: storedToken.deviceId,
      scope: storedToken.scope,
      expiresAt: new Date(Date.now() + this.config.refreshTokenTtl * 1000),
      rotatedFrom: storedToken.id,
    });

    const memberships = await this.storage.getMembershipsByUser(user.id);
    const primaryOrg = memberships[0]?.organizationId;
    const roles = primaryOrg ? (await this.storage.getMembership(user.id, primaryOrg))?.roles : [];

    return this.issueTokens(
      user.id,
      clientId,
      storedToken.scope,
      'password', // Original auth method
      'AAL1',
      primaryOrg,
      roles,
      storedToken.scope.split(' ')
    );
  }

  // ============ Passkey (WebAuthn) ============

  async startPasskeyRegistration(request: PasskeyRegistrationStartRequest): Promise<PasskeyRegistrationStartResponse> {
    const user = await this.storage.getUserById(request.userHandle as UserId) ||
                 await this.storage.getUserByEmail(request.userHandle);
    if (!user) throw new Error('User not found');

    const challenge = this.generateChallenge();
    await this.storage.storePasskeyChallenge(user.id, challenge, 'registration',
      new Date(Date.now() + this.config.passkeyChallengeTtl * 1000));

    const existingPasskeys = await this.storage.getPasskeysByUser(user.id);
    const excludeCredentials = existingPasskeys.map(c => ({
      type: 'public-key' as const,
      id: c.id,
    }));

    return {
      challenge,
      rp: { id: new URL(this.config.issuer).hostname, name: 'Payment Platform' },
      user: {
        id: user.id,
        name: user.email,
        displayName: user.displayName || user.email,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      timeout: 60000,
      attestation: 'none',
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        requireResidentKey: true,
        residentKey: 'required',
        userVerification: 'required',
      },
      excludeCredentials,
    };
  }

  async finishPasskeyRegistration(request: PasskeyRegistrationFinishRequest): Promise<void> {
    // Verify attestation (simplified)
    const credential = request.credential;
    // In production: verify attestationObject, clientDataJSON, origin, etc.

    const userId = this.extractUserHandleFromClientData(credential.response.clientDataJSON) as UserId;
    const challenge = await this.storage.consumePasskeyChallenge(userId, 'registration');
    if (!challenge) throw new Error('Invalid or expired challenge');

    // Store credential
    await this.storage.createCredential({
      id: `cred_${this.randomString(16)}` as CredentialId,
      userId,
      type: 'PASSKEY',
      publicKey: new Uint8Array(Buffer.from(credential.response.attestationObject, 'base64')), // Simplified
      signCount: 0,
      registeredAt: new Date(),
      metadata: {},
    });
  }

  async startPasskeyAuthentication(request: PasskeyAuthenticationStartRequest): Promise<PasskeyAuthenticationStartResponse> {
    let userId: UserId | undefined;
    if (request.userHandle) {
      const user = await this.storage.getUserById(request.userHandle as UserId) ||
                   await this.storage.getUserByEmail(request.userHandle);
      if (user) userId = user.id;
    }

    const challenge = this.generateChallenge();
    if (userId) {
      await this.storage.storePasskeyChallenge(userId, challenge, 'authentication',
        new Date(Date.now() + this.config.passkeyChallengeTtl * 1000));
    }

    const allowCredentials = userId
      ? (await this.storage.getPasskeysByUser(userId)).map(c => ({ type: 'public-key' as const, id: c.id }))
      : [];

    return {
      challenge,
      timeout: 60000,
      rpId: new URL(this.config.issuer).hostname,
      allowCredentials,
      userVerification: 'required',
    };
  }

  async finishPasskeyAuthentication(request: PasskeyAuthenticationFinishRequest): Promise<{ userId: UserId; aal: AAL }> {
    const credential = request.credential;
    // In production: verify authenticatorData, clientDataJSON, signature, signCount

    const userId = this.extractUserHandleFromClientData(credential.response.clientDataJSON) as UserId;
    const challenge = await this.storage.consumePasskeyChallenge(userId, 'authentication');
    if (!challenge) throw new Error('Invalid or expired challenge');

    // Update sign count
    // await this.storage.updateCredential(credential.id, { signCount: newCount, lastUsedAt: new Date() });

    return { userId, aal: 'AAL3' };
  }

  // ============ Password Authentication ============

  async authenticatePassword(email: string, password: string): Promise<{ userId: UserId; aal: AAL } | null> {
    const user = await this.storage.getUserByEmail(email);
    if (!user || user.status !== 'ACTIVE') return null;

    const credentials = await this.storage.getCredentialsByUser(user.id);
    const passwordCred = credentials.find(c => c.type === 'PASSWORD');
    if (!passwordCred || !passwordCred.passwordHash) return null;

    const valid = await this.verifyPassword(password, passwordCred.passwordHash);
    if (!valid) return null;

    // Check for breached password
    if (this.config.password.breachedCheck) {
      const breached = await this.checkBreachedPassword(password);
      if (breached) {
        // Force password reset
        await this.storage.updateUser(user.id, { status: 'PENDING_VERIFICATION' });
        throw new Error('Password found in breach; reset required');
      }
    }

    return { userId: user.id, aal: 'AAL1' };
  }

  async setPassword(userId: UserId, password: string): Promise<void> {
    // Validate password policy
    this.validatePasswordPolicy(password);

    const hash = await this.hashPassword(password);
    const credentials = await this.storage.getCredentialsByUser(userId);
    const existing = credentials.find(c => c.type === 'PASSWORD');

    if (existing) {
      await this.storage.updateCredential(existing.id, { passwordHash: hash });
    } else {
      await this.storage.createCredential({
        id: `cred_${this.randomString(16)}` as CredentialId,
        userId,
        type: 'PASSWORD',
        passwordHash: hash,
        registeredAt: new Date(),
        metadata: {},
      });
    }
  }

  // ============ Policy Evaluation ============

  async evaluatePolicy(request: PolicyDecisionRequest): Promise<PolicyDecisionResponse> {
    const start = Date.now();

    // In production: call OPA/Cedar PDP
    // For now, simple RBAC check
    let decision: 'ALLOW' | 'DENY' | 'CHALLENGE' = 'DENY';

    if (request.principal.type === 'User') {
      const user = await this.storage.getUserById(request.principal.id as UserId);
      if (user && user.status === 'ACTIVE') {
        const memberships = await this.storage.getMembershipsByUser(user.id);
        const hasAdmin = memberships.some(m => m.roles.includes('admin'));
        if (hasAdmin) decision = 'ALLOW';
      }
    }

    return {
      decision,
      evaluationTimeMs: Date.now() - start,
    };
  }

  async getPaymentIdentity(userId: UserId, clientId: ClientId): Promise<PaymentIdentity | null> {
    const user = await this.storage.getUserById(userId);
    if (!user || user.status !== 'ACTIVE') return null;

    const memberships = await this.storage.getMembershipsByUser(userId);
    const primaryOrg = memberships[0]?.organizationId;
    const roles = primaryOrg ? (await this.storage.getMembership(userId, primaryOrg))?.roles : [];

    // Map roles to payment permissions
    const permissions: PaymentPermission[] = [];
    if (roles.includes('admin')) {
      permissions.push('payments:transfer:any', 'payments:read:any', 'accounts:create', 'accounts:close', 'ledger:admin');
    }
    if (roles.includes('billing')) {
      permissions.push('payments:transfer:own', 'payments:read:own', 'accounts:read');
    }
    if (roles.includes('viewer')) {
      permissions.push('payments:read:own');
    }

    // Determine AAL from recent auth
    const sessions = await this.storage.getSessionsByUser(userId);
    const latestSession = sessions[0];
    const aal = latestSession ? 'AAL2' : 'AAL1'; // Simplified

    return {
      userId,
      organizationId: primaryOrg,
      permissions,
      authenticationLevel: aal,
      riskScore: 0.0,
    };
  }

  // ============ Helpers ============

  private async signJWT(payload: object): Promise<string> {
    if (!this.signingKey) throw new Error('Signing key not initialized');

    const header = { alg: this.config.keys.signingAlgorithm, typ: 'JWT', kid: this.config.keys.signingKeyId };
    const encodedHeader = this.base64URLEncode(JSON.stringify(header));
    const encodedPayload = this.base64URLEncode(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const signature = await crypto.subtle.sign(
      this.config.keys.signingAlgorithm === 'RS256' ? 'RSASSA-PKCS1-v1_5' : 'ECDSA',
      this.signingKey.privateKey,
      new TextEncoder().encode(signingInput)
    );

    return `${signingInput}.${this.base64URLEncode(new Uint8Array(signature))}`;
  }

  private async verifyJWT(token: string): Promise<object> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid token format');

    const [headerB64, payloadB64, signatureB64] = parts;
    const signingInput = `${headerB64}.${payloadB64}`;

    const header = JSON.parse(this.base64URLDecode(headerB64));
    const kid = header.kid;
    const jwk = this.jwksCache?.keys.find(k => k.kid === kid);
    if (!jwk) throw new Error('Key not found');

    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: jwk.alg === 'RS256' ? 'RSASSA-PKCS1-v1_5' : 'ECDSA', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const valid = await crypto.subtle.verify(
      jwk.alg === 'RS256' ? 'RSASSA-PKCS1-v1_5' : 'ECDSA',
      publicKey,
      this.base64URLDecodeToBytes(signatureB64),
      new TextEncoder().encode(signingInput)
    );

    if (!valid) throw new Error('Invalid signature');

    return JSON.parse(this.base64URLDecode(payloadB64));
  }

  private async hashToken(token: string): Promise<Uint8Array> {
    const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    return new Uint8Array(buffer);
  }

  private async hashPassword(password: string): Promise<Uint8Array> {
    // Use Argon2id in production (via @noble/hashes or similar)
    const encoder = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const hash = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      key,
      256
    );
    return new Uint8Array([...salt, ...new Uint8Array(hash)]);
  }

  private async verifyPassword(password: string, hash: Uint8Array): Promise<boolean> {
    const salt = hash.slice(0, 16);
    const storedHash = hash.slice(16);
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const computedHash = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      key,
      256
    );
    return this.constantTimeEqual(storedHash, new Uint8Array(computedHash));
  }

  private validatePasswordPolicy(password: string): void {
    if (password.length < this.config.password.minLength) {
      throw new Error(`Password must be at least ${this.config.password.minLength} characters`);
    }
    if (this.config.password.requireUppercase && !/[A-Z]/.test(password)) {
      throw new Error('Password must contain uppercase letter');
    }
    if (this.config.password.requireLowercase && !/[a-z]/.test(password)) {
      throw new Error('Password must contain lowercase letter');
    }
    if (this.config.password.requireNumber && !/[0-9]/.test(password)) {
      throw new Error('Password must contain number');
    }
    if (this.config.password.requireSymbol && !/[^A-Za-z0-9]/.test(password)) {
      throw new Error('Password must contain symbol');
    }
  }

  private async checkBreachedPassword(password: string): Promise<boolean> {
    // In production: call HIBP API with k-anonymity
    return false;
  }

  private async computePKCEChallenge(verifier: string, method: string): Promise<string> {
    if (method === 'S256') {
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      return this.base64URLEncode(new Uint8Array(hash));
    }
    return verifier; // plain
  }

  private generateTokenId(): string {
    return `tk_${this.randomString(24)}`;
  }

  private generateRefreshToken(): string {
    return `rt_${this.randomString(32)}`;
  }

  private generateAuthCode(): string {
    return `auth_${this.randomString(32)}`;
  }

  private generateChallenge(): string {
    return this.base64URLEncode(crypto.getRandomValues(new Uint8Array(32)));
  }

  private randomString(length: number): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    return Array.from(crypto.getRandomValues(new Uint8Array(length)))
      .map(x => chars[x % chars.length])
      .join('');
  }

  private extractUserHandleFromClientData(clientDataJSON: string): string {
    const data = JSON.parse(this.base64URLDecode(clientDataJSON));
    return data.userHandle || data.origin; // Simplified
  }

  private base64URLEncode(input: string | Uint8Array): string {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    return btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  private base64URLDecode(input: string): string {
    const padded = input + '='.repeat((4 - input.length % 4) % 4);
    const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(new Uint8Array([...binary].map(c => c.charCodeAt(0))));
  }

  private base64URLDecodeToBytes(input: string): Uint8Array {
    const padded = input + '='.repeat((4 - input.length % 4) % 4);
    const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return new Uint8Array([...binary].map(c => c.charCodeAt(0)));
  }

  private constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a[i] ^ b[i];
    }
    return result === 0;
  }
}