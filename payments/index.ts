/**
 * Payment Ledger — Main Entry Point
 * Distributed payment ledger with Raft consensus
 */

export * from './types';
export * from './ledger';
export * from './gateway';

// ============ Package Info ============

export const PAYMENTS_VERSION = '1.0.0';
export const PAYMENTS_NAME = '@company/payments';

// ============ Factory ============

import { Ledger, LedgerConfig } from './ledger';
import { PaymentGateway, GatewayConfig } from './gateway';

export interface PaymentsModuleConfig {
  ledger: LedgerConfig;
  gateway: GatewayConfig;
}

export interface PaymentsModule {
  ledger: Ledger;
  gateway: PaymentGateway;
}

export function createPaymentsModule(config: PaymentsModuleConfig): PaymentsModule {
  const ledger = new Ledger(config.ledger);
  const gateway = new PaymentGateway(config.gateway);
  return { ledger, gateway };
}

// ============ Default Configuration ============

export const defaultLedgerConfig: LedgerConfig = {
  nodeId: process.env.NODE_ID || 'node-1',
  region: process.env.REGION || 'us-east-1',
  shardCount: parseInt(process.env.SHARD_COUNT || '1', 10),
  snapshotInterval: parseInt(process.env.SNAPSHOT_INTERVAL || '10000', 10),
  maxTxPerBlock: parseInt(process.env.MAX_TX_PER_BLOCK || '1000', 10),
};

export const defaultGatewayConfig: GatewayConfig = {
  ledger: null as any, // Set after ledger creation
  authServiceUrl: process.env.AUTH_SERVICE_URL || 'https://auth.example.com',
  jwtVerificationKey: process.env.JWT_VERIFICATION_KEY || '',
};

// ============ Health Check ============

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  checks: {
    ledger: boolean;
    auth: boolean;
    database: boolean;
  };
  version: string;
  uptime: number;
}

export async function healthCheck(module: PaymentsModule): Promise<HealthStatus> {
  const checks = {
    ledger: true, // Would check Raft status
    auth: true,   // Would check auth service
    database: true, // Would check CockroachDB
  };

  return {
    status: Object.values(checks).every(v => v) ? 'healthy' : 'degraded',
    checks,
    version: PAYMENTS_VERSION,
    uptime: process.uptime(),
  };
}