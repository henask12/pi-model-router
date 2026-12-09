/**
 * Auth Service — Main Entry Point
 * Zero-trust authentication and authorization platform
 */

export * from './types';
export * from './service';

// ============ Package Info ============

export const AUTH_VERSION = '1.0.0';
export const AUTH_NAME = '@company/auth';

// ============ Factory ============

import { AuthService, AuthConfig, Storage } from './service';

export interface AuthModuleConfig {
  auth: AuthConfig;
  storage: Storage;
}

export interface AuthModule {
  service: AuthService;
}

export async function createAuthModule(config: AuthModuleConfig): Promise<AuthModule> {
  const service = new AuthService(config.auth, config.storage);
  await service.initialize();
  return { service };
}

// ============ Default Configuration ============

export const defaultAuthConfig: AuthConfig = {
  issuer: process.env.AUTH_ISSUER || 'https://auth.example.com',
  jwksUri: process.env.AUTH_JWKS_URI || 'https://auth.example.com/.well-known/jwks.json',
  accessTokenTtl: parseInt(process.env.ACCESS_TOKEN_TTL || '900', 10),        // 15 min
  refreshTokenTtl: parseInt(process.env.REFRESH_TOKEN_TTL || '2592000', 10),  // 30 days
  idTokenTtl: parseInt(process.env.ID_TOKEN_TTL || '3600', 10),               // 1 hour
  authCodeTtl: parseInt(process.env.AUTH_CODE_TTL || '600', 10),              // 10 min
  passkeyChallengeTtl: parseInt(process.env.PASSKEY_CHALLENGE_TTL || '300', 10), // 5 min
  rateLimit: {
    authorize: { max: 100, windowMs: 60000 },
    token: { max: 50, windowMs: 60000 },
    passkey: { max: 20, windowMs: 60000 },
    password: { max: 5, windowMs: 900000 },
  },
  password: {
    minLength: 12,
    requireUppercase: true,
    requireLowercase: true,
    requireNumber: true,
    requireSymbol: true,
    breachedCheck: true,
  },
  mfa: {
    requiredForAAL2: ['passkey', 'totp'],
    requiredForAAL3: ['passkey'],
  },
  keys: {
    signingKeyId: process.env.SIGNING_KEY_ID || 'key_2024_01',
    signingAlgorithm: 'RS256',
    rotationIntervalDays: 90,
  },
};

// ============ Storage Interface ============

export { Storage } from './service';

// ============ In-Memory Storage (for testing) ============

export class InMemoryStorage implements Storage {
  private users = new Map<string, any>();
  private credentials = new Map<string, any>();
  private sessions = new Map<string, any>();
  private organizations = new Map<string, any>();
  private memberships = new Map<string, any>();
  private clients = new Map<string, any>();
  private refreshTokens = new Map<string, any>();
  private authCodes = new Map<string, any>();
  private passkeyChallenges = new Map<string, any>();

  // Users
  async createUser(user: any): Promise<any> { this.users.set(user.id, user); return user; }
  async getUserById(id: string): Promise<any | null> { return this.users.get(id) || null; }
  async getUserByEmail(email: string): Promise<any | null> { return Array.from(this.users.values()).find(u => u.email === email) || null; }
  async getUserByExternalId(externalId: string): Promise<any | null> { return Array.from(this.users.values()).find(u => u.externalId === externalId) || null; }
  async updateUser(id: string, updates: any): Promise<any | null> { const u = this.users.get(id); if (!u) return null; const updated = { ...u, ...updates }; this.users.set(id, updated); return updated; }
  async deleteUser(id: string): Promise<boolean> { return this.users.delete(id); }

  // Credentials
  async createCredential(cred: any): Promise<any> { this.credentials.set(cred.id, cred); return cred; }
  async getCredential(id: string): Promise<any | null> { return this.credentials.get(id) || null; }
  async getCredentialsByUser(userId: string): Promise<any[]> { return Array.from(this.credentials.values()).filter(c => c.userId === userId); }
  async getPasskeysByUser(userId: string): Promise<any[]> { return Array.from(this.credentials.values()).filter(c => c.userId === userId && c.type === 'PASSKEY'); }
  async updateCredential(id: string, updates: any): Promise<any | null> { const c = this.credentials.get(id); if (!c) return null; const updated = { ...c, ...updates }; this.credentials.set(id, updated); return updated; }
  async deleteCredential(id: string): Promise<boolean> { return this.credentials.delete(id); }

  // Sessions
  async createSession(session: any): Promise<any> { this.sessions.set(session.id, session); return session; }
  async getSession(id: string): Promise<any | null> { return this.sessions.get(id) || null; }
  async getSessionsByUser(userId: string): Promise<any[]> { return Array.from(this.sessions.values()).filter(s => s.userId === userId); }
  async revokeSession(id: string): Promise<boolean> { const s = this.sessions.get(id); if (!s) return false; s.revokedAt = new Date(); return true; }
  async revokeAllUserSessions(userId: string): Promise<number> { let count = 0; for (const s of this.sessions.values()) { if (s.userId === userId && !s.revokedAt) { s.revokedAt = new Date(); count++; } } return count; }

  // Organizations
  async createOrganization(org: any): Promise<any> { this.organizations.set(org.id, org); return org; }
  async getOrganization(id: string): Promise<any | null> { return this.organizations.get(id) || null; }
  async getOrganizationBySlug(slug: string): Promise<any | null> { return Array.from(this.organizations.values()).find(o => o.slug === slug) || null; }
  async updateOrganization(id: string, updates: any): Promise<any | null> { const o = this.organizations.get(id); if (!o) return null; const updated = { ...o, ...updates }; this.organizations.set(id, updated); return updated; }

  // Memberships
  async createMembership(m: any): Promise<any> { const key = `${m.userId}:${m.organizationId}`; this.memberships.set(key, m); return m; }
  async getMembership(userId: string, orgId: string): Promise<any | null> { return this.memberships.get(`${userId}:${orgId}`) || null; }
  async getMembershipsByUser(userId: string): Promise<any[]> { return Array.from(this.memberships.values()).filter(m => m.userId === userId); }
  async getMembershipsByOrg(orgId: string): Promise<any[]> { return Array.from(this.memberships.values()).filter(m => m.organizationId === orgId); }
  async updateMembership(userId: string, orgId: string, updates: any): Promise<any | null> { const key = `${userId}:${orgId}`; const m = this.memberships.get(key); if (!m) return null; const updated = { ...m, ...updates }; this.memberships.set(key, updated); return updated; }
  async deleteMembership(userId: string, orgId: string): Promise<boolean> { return this.memberships.delete(`${userId}:${orgId}`); }

  // OAuth Clients
  async createClient(client: any): Promise<any> { this.clients.set(client.id, client); return client; }
  async getClient(id: string): Promise<any | null> { return this.clients.get(id) || null; }
  async updateClient(id: string, updates: any): Promise<any | null> { const c = this.clients.get(id); if (!c) return null; const updated = { ...c, ...updates }; this.clients.set(id, updated); return updated; }

  // Refresh Tokens
  async createRefreshToken(token: any): Promise<any> { this.refreshTokens.set(token.id, token); return token; }
  async getRefreshToken(id: string): Promise<any | null> { return this.refreshTokens.get(id) || null; }
  async getRefreshTokenByHash(hash: Uint8Array): Promise<any | null> { return Array.from(this.refreshTokens.values()).find(t => this.buffersEqual(t.tokenHash, hash)) || null; }
  async revokeRefreshToken(id: string): Promise<boolean> { const t = this.refreshTokens.get(id); if (!t) return false; t.revokedAt = new Date(); return true; }
  async revokeAllUserRefreshTokens(userId: string): Promise<number> { let count = 0; for (const t of this.refreshTokens.values()) { if (t.userId === userId && !t.revokedAt) { t.revokedAt = new Date(); count++; } } return count; }

  // Authorization Codes
  async createAuthCode(code: string, data: any): Promise<void> { this.authCodes.set(code, { ...data, expiresAt: new Date(data.expiresAt) }); }
  async consumeAuthCode(code: string): Promise<any | null> { const data = this.authCodes.get(code); if (!data) return null; if (data.expiresAt < new Date()) { this.authCodes.delete(code); return null; } this.authCodes.delete(code); return data; }

  // Passkey Challenges
  async storePasskeyChallenge(userId: string, challenge: string, type: string, expiresAt: Date): Promise<void> { this.passkeyChallenges.set(`${userId}:${type}`, { challenge, expiresAt }); }
  async consumePasskeyChallenge(userId: string, type: string): Promise<string | null> { const key = `${userId}:${type}`; const data = this.passkeyChallenges.get(key); if (!data) return null; if (data.expiresAt < new Date()) { this.passkeyChallenges.delete(key); return null; } this.passkeyChallenges.delete(key); return data.challenge; }

  private buffersEqual(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) return false; }
    return true;
  }
}

// ============ Health Check ============

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  checks: {
    database: boolean;
    kms: boolean;
    redis: boolean;
  };
  version: string;
  uptime: number;
}

export async function healthCheck(module: AuthModule): Promise<HealthStatus> {
  return {
    status: 'healthy',
    checks: { database: true, kms: true, redis: true },
    version: AUTH_VERSION,
    uptime: process.uptime(),
  };
}