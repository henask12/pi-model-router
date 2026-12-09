/**
 * Auth Service — Core Types
 * Shared with payments/ via @company/auth-types
 */

export type UserId = `usr_${string}`;
export type OrganizationId = `org_${string}`;
export type ClientId = `cli_${string}`;
export type SessionId = `ses_${string}`;
export type CredentialId = `cred_${string}`;
export type DeviceId = `dev_${string}`;

export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION' | 'DEACTIVATED' | 'DELETED';
export type OrganizationStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED';
export type CredentialType = 'PASSKEY' | 'PASSWORD' | 'TOTP' | 'RECOVERY_CODE' | 'DEVICE_KEY';
export type AuthMethod = 'password' | 'passkey' | 'totp' | 'recovery_code' | 'sso_saml' | 'sso_oidc' | 'client_credentials';
export type AAL = 'AAL1' | 'AAL2' | 'AAL3';
export type GrantType = 'authorization_code' | 'client_credentials' | 'refresh_token' | 'urn:ietf:params:oauth:grant-type:device_code' | 'urn:ietf:params:oauth:grant-type:token-exchange';

export interface User {
  id: UserId;
  externalId?: string;           // SSO subject, social provider ID
  email: string;
  emailVerified: boolean;
  phone?: string;
  phoneVerified: boolean;
  displayName?: string;
  status: UserStatus;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface Credential {
  id: CredentialId;
  userId: UserId;
  type: CredentialType;
  publicKey?: Uint8Array;        // For passkeys (COSE key)
  passwordHash?: Uint8Array;     // Argon2id hash
  totpSecret?: Uint8Array;       // Encrypted TOTP secret
  aaguid?: string;               // Authenticator attestation GUID
  signCount: number;             // Passkey counter
  registeredAt: Date;
  lastUsedAt?: Date;
  metadata: Record<string, unknown>;
}

export interface Session {
  id: SessionId;
  userId: UserId;
  deviceId: DeviceId;
  deviceName?: string;
  ip?: string;
  userAgent?: string;
  refreshTokenHash: Uint8Array;  // SHA-256
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
}

export interface Organization {
  id: OrganizationId;
  name: string;
  slug: string;
  status: OrganizationStatus;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface Membership {
  id: string;
  userId: UserId;
  organizationId: OrganizationId;
  roles: string[];
  attributes: Record<string, unknown>;
  createdAt: Date;
}

export interface OAuthClient {
  id: ClientId;
  secretHash: Uint8Array;        // Argon2id hash
  name: string;
  redirectUris: string[];
  grantTypes: GrantType[];
  scopes: string[];
  tokenEndpointAuthMethod: 'client_secret_basic' | 'client_secret_post' | 'client_secret_jwt' | 'private_key_jwt' | 'none';
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface AccessTokenClaims {
  iss: string;
  sub: UserId;
  aud: string[];
  exp: number;
  iat: number;
  jti: string;
  scope: string;
  client_id: ClientId;
  org_id?: OrganizationId;
  roles?: string[];
  permissions?: string[];
  acr: AAL;
  amr: AuthMethod[];
  cnf?: {
    jkt?: string;                // JWK thumbprint for DPoP
    x5t?: string;                // X.509 thumbprint for mTLS
  };
  auth_time?: number;
}

export interface IDTokenClaims {
  iss: string;
  sub: UserId;
  aud: ClientId;
  exp: number;
  iat: number;
  auth_time: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
  updated_at?: number;
  org_id?: OrganizationId;
  roles?: string[];
}

export interface RefreshToken {
  id: string;
  userId: UserId;
  clientId: ClientId;
  deviceId: DeviceId;
  scope: string;
  expiresAt: Date;
  rotatedFrom?: string;          // Previous refresh token ID
  revokedAt?: Date;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token?: string;
  scope: string;
  id_token?: string;
}

export interface IntrospectionResponse {
  active: boolean;
  scope?: string;
  client_id?: ClientId;
  username?: string;
  token_type?: 'Bearer';
  exp?: number;
  iat?: number;
  sub?: UserId;
  aud?: string[];
  org_id?: OrganizationId;
  permissions?: string[];
  acr?: AAL;
}

export interface JWKS {
  keys: JWK[];
}

export interface JWK {
  kty: 'RSA' | 'EC' | 'OKP';
  use?: 'sig' | 'enc';
  kid: string;
  alg?: 'RS256' | 'ES256' | 'EdDSA';
  n?: string;    // RSA modulus
  e?: string;    // RSA exponent
  crv?: string;  // EC curve
  x?: string;    // EC/OKP x coordinate
  y?: string;    // EC y coordinate
}

export interface AuthorizationRequest {
  response_type: 'code';
  client_id: ClientId;
  redirect_uri: string;
  scope: string;
  state?: string;
  code_challenge?: string;
  code_challenge_method?: 'S256';
  nonce?: string;
  prompt?: 'none' | 'login' | 'consent' | 'select_account';
  max_age?: number;
  ui_locales?: string;
  claims_locales?: string;
  acr_values?: string;
}

export interface TokenRequest {
  grant_type: GrantType;
  code?: string;
  redirect_uri?: string;
  code_verifier?: string;
  client_id?: ClientId;
  client_secret?: string;
  client_assertion?: string;
  client_assertion_type?: string;
  refresh_token?: string;
  scope?: string;
  device_code?: string;
  subject_token?: string;
  subject_token_type?: string;
  actor_token?: string;
  actor_token_type?: string;
}

export interface RevocationRequest {
  token: string;
  token_type_hint?: 'access_token' | 'refresh_token';
  client_id?: ClientId;
  client_secret?: string;
}

export interface PasskeyRegistrationStartRequest {
  userHandle: string;  // User ID or email
}

export interface PasskeyRegistrationStartResponse {
  challenge: string;   // Base64URL encoded
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { type: 'public-key'; alg: number }[];
  timeout: number;
  attestation: 'none' | 'indirect' | 'direct';
  authenticatorSelection: {
    authenticatorAttachment?: 'platform' | 'cross-platform';
    requireResidentKey?: boolean;
    residentKey?: 'required' | 'preferred' | 'discouraged';
    userVerification?: 'required' | 'preferred' | 'discouraged';
  };
  excludeCredentials?: { type: 'public-key'; id: string }[];
}

export interface PasskeyRegistrationFinishRequest {
  credential: {
    id: string;
    rawId: string;
    type: 'public-key';
    response: {
      attestationObject: string;
      clientDataJSON: string;
    };
  };
}

export interface PasskeyAuthenticationStartRequest {
  userHandle?: string;
}

export interface PasskeyAuthenticationStartResponse {
  challenge: string;
  timeout: number;
  rpId: string;
  allowCredentials: { type: 'public-key'; id: string }[];
  userVerification: 'required' | 'preferred' | 'discouraged';
}

export interface PasskeyAuthenticationFinishRequest {
  credential: {
    id: string;
    rawId: string;
    type: 'public-key';
    response: {
      authenticatorData: string;
      clientDataJSON: string;
      signature: string;
      userHandle?: string;
    };
  };
}

export interface PolicyDecisionRequest {
  principal: {
    type: 'User' | 'Service';
    id: UserId | ClientId;
    attributes?: Record<string, unknown>;
  };
  action: string;
  resource: {
    type: string;
    id: string;
    attributes?: Record<string, unknown>;
  };
  context?: Record<string, unknown>;
}

export interface PolicyDecisionResponse {
  decision: 'ALLOW' | 'DENY' | 'CHALLENGE';
  obligations?: Record<string, unknown>[];
  advice?: Record<string, unknown>[];
  evaluationTimeMs: number;
}

export interface AuthContext {
  userId: UserId;
  organizationId?: OrganizationId;
  clientId?: ClientId;
  sessionId?: SessionId;
  permissions: string[];
  roles: string[];
  authenticationLevel: AAL;
  riskScore: number;  // 0.0 - 1.0
  ip?: string;
  userAgent?: string;
  deviceId?: DeviceId;
  mfaVerified: boolean;
  authenticatedAt: Date;
}

export interface PaymentIdentity {
  userId: UserId;
  organizationId?: OrganizationId;
  permissions: PaymentPermission[];
  authenticationLevel: AAL;
  riskScore: number;
}

export type PaymentPermission =
  | 'payments:transfer:own'
  | 'payments:transfer:any'
  | 'payments:read:own'
  | 'payments:read:any'
  | 'accounts:create'
  | 'accounts:close'
  | 'accounts:read'
  | 'accounts:write'
  | 'ledger:admin';

export const PAYMENT_PERMISSIONS: PaymentPermission[] = [
  'payments:transfer:own',
  'payments:transfer:any',
  'payments:read:own',
  'payments:read:any',
  'accounts:create',
  'accounts:close',
  'accounts:read',
  'accounts:write',
  'ledger:admin',
];

export function hasPermission(identity: PaymentIdentity, permission: PaymentPermission): boolean {
  return identity.permissions.includes(permission);
}

export function requiresAAL(identity: PaymentIdentity, requiredAAL: AAL): boolean {
  const levels: Record<AAL, number> = { AAL1: 1, AAL2: 2, AAL3: 3 };
  return levels[identity.authenticationLevel] >= levels[requiredAAL];
}