import type { EffortLevel, ModelRef, PolicyConfig, TierId } from "./types.ts";

const TIER_ORDER: TierId[] = ["T0", "T1", "T1_alt", "T2"];

export const tierOfModel = (policy: PolicyConfig, model: ModelRef): TierId | null => {
  for (const [tier, ref] of Object.entries(policy.tiers) as [TierId, ModelRef][]) {
    if (ref === model) return tier;
  }
  return null;
};

export const modelOfTier = (policy: PolicyConfig, tier: TierId): ModelRef => {
  const model = policy.tiers[tier];
  if (!model) throw new Error(`Unknown tier ${tier}`);
  return model;
};

export const tierRank = (tier: TierId): number => {
  if (tier === "T0") return 0;
  if (tier === "T1" || tier === "T1_alt") return 1;
  return 2;
};

export const raiseTier = (policy: PolicyConfig, model: ModelRef): ModelRef => {
  const tier = tierOfModel(policy, model) ?? "T0";
  if (tier === "T0") return policy.tiers.T1;
  if (tier === "T1" || tier === "T1_alt") return policy.tiers.T2;
  return policy.tiers.T2;
};

export const lowerTier = (policy: PolicyConfig, model: ModelRef): ModelRef => {
  const tier = tierOfModel(policy, model) ?? "T2";
  if (tier === "T2") return policy.tiers.T1;
  if (tier === "T1" || tier === "T1_alt") return policy.tiers.T0;
  return policy.tiers.T0;
};

const EFFORT_ORDER: EffortLevel[] = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

export const raiseEffort = (effort: EffortLevel): EffortLevel => {
  const i = EFFORT_ORDER.indexOf(effort);
  if (i < 0) return "medium";
  return EFFORT_ORDER[Math.min(EFFORT_ORDER.length - 1, i + 1)]!;
};

export const lowerEffort = (effort: EffortLevel): EffortLevel => {
  const i = EFFORT_ORDER.indexOf(effort);
  if (i < 0) return "low";
  return EFFORT_ORDER[Math.max(0, i - 1)]!;
};

export const defaultEffortFor = (policy: PolicyConfig, model: ModelRef): EffortLevel =>
  policy.defaultEffort[model] ?? "medium";

export const sensitiveFloorTier = (
  policy: PolicyConfig,
  paths: string[],
): TierId | null => {
  let floor: TierId | null = null;
  for (const path of paths) {
    const normalized = path.replaceAll("\\", "/");
    for (const rule of policy.sensitivePathFloors) {
      if (!normalized.includes(rule.pattern)) continue;
      if (!floor || tierRank(rule.minTier) > tierRank(floor)) {
        floor = rule.minTier;
      }
    }
  }
  return floor;
};

export const ensureAtLeastTier = (
  policy: PolicyConfig,
  model: ModelRef,
  floor: TierId,
): ModelRef => {
  const current = tierOfModel(policy, model) ?? "T0";
  if (tierRank(current) >= tierRank(floor)) return model;
  if (floor === "T2") return policy.tiers.T2;
  if (floor === "T1" || floor === "T1_alt") return policy.tiers.T1;
  return policy.tiers.T0;
};

export const isAllowed = (policy: PolicyConfig, model: ModelRef): boolean =>
  policy.allowedModels.includes(model);

export { TIER_ORDER };
