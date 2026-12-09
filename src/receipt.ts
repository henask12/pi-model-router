import { usageToUsd } from "./cost/estimate.ts";
import type {
  DecisionRecord,
  PolicyConfig,
  PriceTable,
  UsageReport,
} from "./types.ts";

export type TaskReceipt = {
  modelMix: Record<string, number>;
  switchCount: number;
  estimatedCostUsd: number;
  estimatedPinnedACostUsd: number;
  cacheHitRate: number;
  decisions: number;
  note: string;
};

export const buildReceipt = (args: {
  policy: PolicyConfig;
  prices: PriceTable;
  decisions: DecisionRecord[];
  usages: Array<{ model: string; usage: UsageReport }>;
}): TaskReceipt => {
  const modelMix: Record<string, number> = {};
  let switchCount = 0;
  let cacheRead = 0;
  let cacheWrite = 0;
  let uncachedInput = 0;
  let estimatedCostUsd = 0;

  for (const d of args.decisions) {
    modelMix[d.decision.model] = (modelMix[d.decision.model] ?? 0) + 1;
    if (d.decision.switched) switchCount += 1;
  }

  for (const row of args.usages) {
    cacheRead += row.usage.cacheRead;
    cacheWrite += row.usage.cacheWrite;
    uncachedInput += row.usage.input;
    estimatedCostUsd += usageToUsd(args.prices, row.model, row.usage);
  }

  const denom = cacheRead + cacheWrite + uncachedInput;
  const cacheHitRate = denom === 0 ? 0 : cacheRead / denom;

  // Counterfactual: same recorded tokens priced as if pinned to configuration A.
  let estimatedPinnedACostUsd = 0;
  const aModel = args.policy.baselines.A.model;
  for (const d of args.decisions) {
    const prefix = d.estimates.prefixTokens;
    const synthetic = {
      input: d.actualUsage?.input ?? Math.max(0, prefix - (d.actualUsage?.cacheRead ?? 0)),
      output: d.actualUsage?.output ?? 800,
      cacheRead: d.actualUsage?.cacheRead ?? (d.estimates.cacheWarm ? prefix : 0),
      cacheWrite: d.actualUsage?.cacheWrite ?? 0,
    };
    estimatedPinnedACostUsd += usageToUsd(args.prices, aModel, synthetic);
  }

  return {
    modelMix,
    switchCount,
    estimatedCostUsd,
    estimatedPinnedACostUsd,
    cacheHitRate,
    decisions: args.decisions.length,
    note: "Pinned-A cost is an estimate from recorded prefix/usage, not a second live run.",
  };
};

export const formatReceipt = (receipt: TaskReceipt): string => {
  const mix = Object.entries(receipt.modelMix)
    .map(([model, n]) => `${model}×${n}`)
    .join(", ");
  return [
    "Routed Harness receipt",
    `Decisions: ${receipt.decisions}`,
    `Model mix: ${mix || "(none)"}`,
    `Switches: ${receipt.switchCount}`,
    `Est. cost: $${receipt.estimatedCostUsd.toFixed(4)}`,
    `Est. cost if pinned to A: $${receipt.estimatedPinnedACostUsd.toFixed(4)} (estimate)`,
    `Cache hit rate: ${(receipt.cacheHitRate * 100).toFixed(1)}%`,
    receipt.note,
  ].join("\n");
};
