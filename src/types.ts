export type EffortLevel =
  | "off"
  | "minimal"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max";

export type TierId = "T0" | "T1" | "T1_alt" | "T2";

export type EngineName = "rules" | "jev";

export type ModelRef = string;

export type Suggestion = {
  model: ModelRef;
  effort: EffortLevel;
  confidence: number;
  reasons: string[];
  engine: EngineName;
};

export type PolicyDecision = {
  model: ModelRef;
  effort: EffortLevel;
  switched: boolean;
  ruleIds: string[];
  reasons: string[];
  suggestion: Suggestion;
  blockedBelowFloor: boolean;
};

export type CostEstimate = {
  prefixTokens: number;
  cacheWarm: boolean;
  secondsSinceLastCall: number | null;
  stayUsd: number;
  switchUsd: number;
  switchPaysImmediately: boolean;
  notes: string[];
};

export type UsageReport = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  totalTokens?: number;
};

export type SessionSignals = {
  turn: number;
  failedCommandStreak: number;
  failedTestStreak: number;
  sameRegionEditCount: number;
  turnsWithoutProgress: number;
  touchedPaths: string[];
  lastToolNames: string[];
  lastAssistantText: string;
  lastUserText: string;
  consecutiveCleanTurns: number;
};

export type EngineInput = {
  level: "call" | "subtask";
  signals: SessionSignals;
  currentModel: ModelRef | null;
  currentEffort: EffortLevel | null;
  prefixTokens: number;
  taskText: string;
  subtaskSpec?: string;
};

export type DecisionRecord = {
  ts: string;
  taskId?: string;
  level: "call" | "subtask";
  engine: EngineName;
  engineInput: {
    signals: SessionSignals;
    currentModel: ModelRef | null;
    currentEffort: EffortLevel | null;
    prefixTokens: number;
    taskTextHash: string;
    subtaskSpecHash?: string;
  };
  engineOutput: Suggestion;
  policyRuleIds: string[];
  decision: {
    model: ModelRef;
    effort: EffortLevel;
    switched: boolean;
    blockedBelowFloor: boolean;
    reasons: string[];
  };
  estimates: CostEstimate;
  actualUsage?: UsageReport;
  outcome?: "pass" | "fail" | "unknown" | "aborted";
  routingEnabled: boolean;
};

export type ModelPrice = {
  provider: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
  cacheTtlSeconds: number;
};

export type PriceTable = {
  asOf: string;
  notes?: string;
  models: Record<ModelRef, ModelPrice>;
};

export type SensitiveFloor = {
  pattern: string;
  minTier: TierId;
};

export type PolicyConfig = {
  version: string;
  engine: EngineName;
  allowedModels: ModelRef[];
  tiers: Record<TierId, ModelRef>;
  defaultEffort: Record<ModelRef, EffortLevel>;
  baselines: {
    A: { model: ModelRef; effort: EffortLevel };
    B: { model: ModelRef; effort: EffortLevel };
  };
  costCeilingUsdPerTask: number;
  latencyTargetMsPerCall: number;
  sensitivePathFloors: SensitiveFloor[];
  stepUp: {
    failedCommandStreak: number;
    failedTestStreak: number;
    sameRegionEditCount: number;
    turnsWithoutProgress: number;
    onStepUp: string;
  };
  stepDown: {
    cleanTurnsRequired: number;
    onStepDown: string;
  };
  noSwitch: {
    minEstimatedSavingsUsd: number;
    blockIfWarmCacheAndSwitchCostMultiplier: number;
    preferEffortChangeWhenCacheWarm: boolean;
  };
  subtask: {
    defaultTier: TierId;
    includeParentSignals: boolean;
  };
};

export type RouterRuntimeState = {
  enabled: boolean;
  decisions: DecisionRecord[];
  lastDecision?: DecisionRecord;
  pendingEstimate?: CostEstimate;
  currentModel: ModelRef | null;
  currentEffort: EffortLevel | null;
  lastCallAt: number | null;
  cacheResetReason: "none" | "compaction" | "idle" | "model_switch" | "subtask_start";
  taskCostUsd: number;
  switchCount: number;
  pinnedOverride: { model: ModelRef; effort: EffortLevel } | null;
  signals: SessionSignals;
};
