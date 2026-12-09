import { estimateStayVsSwitch } from "../cost/estimate.ts";
import {
  defaultEffortFor,
  ensureAtLeastTier,
  isAllowed,
  lowerEffort,
  raiseEffort,
  raiseTier,
  sensitiveFloorTier,
  tierOfModel,
} from "../tier.ts";
import type {
  CostEstimate,
  PolicyConfig,
  PolicyDecision,
  PriceTable,
  Suggestion,
  SessionSignals,
  ModelRef,
  EffortLevel,
} from "../types.ts";

export type ApplyArgs = {
  policy: PolicyConfig;
  prices: PriceTable;
  suggestion: Suggestion;
  signals: SessionSignals;
  currentModel: ModelRef | null;
  currentEffort: EffortLevel | null;
  prefixTokens: number;
  lastCallAt: number | null;
  cacheResetReason: "none" | "compaction" | "idle" | "model_switch" | "subtask_start";
  taskCostUsd: number;
  routingEnabled: boolean;
  pinnedOverride: { model: ModelRef; effort: EffortLevel } | null;
};

export type ApplyResult = {
  decision: PolicyDecision;
  estimates: CostEstimate;
};

/**
 * Policy decides. Engine suggestion is advice only.
 * Task text / engine output can raise a tier but never push below a floor.
 */
export const applyPolicy = (args: ApplyArgs): ApplyResult => {
  const ruleIds: string[] = [];
  const reasons: string[] = [];
  let blockedBelowFloor = false;

  if (!args.routingEnabled || args.pinnedOverride) {
    const pinned =
      args.pinnedOverride ??
      (args.currentModel
        ? {
            model: args.currentModel,
            effort: args.currentEffort ?? defaultEffortFor(args.policy, args.currentModel),
          }
        : args.policy.baselines.A);
    ruleIds.push("routing_disabled_or_pinned");
    reasons.push("Routing off or pinned; using single model");
    const estimates = estimateStayVsSwitch({
      prices: args.prices,
      currentModel: args.currentModel,
      candidateModel: pinned.model,
      prefixTokens: args.prefixTokens,
      lastCallAt: args.lastCallAt,
      cacheResetReason: args.cacheResetReason,
    });
    return {
      decision: {
        model: pinned.model,
        effort: pinned.effort,
        switched: args.currentModel !== null && args.currentModel !== pinned.model,
        ruleIds,
        reasons,
        suggestion: args.suggestion,
        blockedBelowFloor: false,
      },
      estimates,
    };
  }

  let model = args.suggestion.model;
  let effort = args.suggestion.effort;

  if (!isAllowed(args.policy, model)) {
    ruleIds.push("allowed_models");
    reasons.push(`${model} not allowed; falling back to T1`);
    model = args.policy.tiers.T1;
    effort = defaultEffortFor(args.policy, model);
  }

  // Sensitive-path floors — cannot be lowered by engine or ticket text.
  const floor = sensitiveFloorTier(args.policy, args.signals.touchedPaths);
  if (floor) {
    const before = model;
    model = ensureAtLeastTier(args.policy, model, floor);
    if (model !== before) {
      blockedBelowFloor = true;
      ruleIds.push("sensitive_path_floor");
      reasons.push(`Sensitive path floor ${floor} raised model to ${model}`);
      effort = defaultEffortFor(args.policy, model);
    } else {
      ruleIds.push("sensitive_path_floor_ok");
    }
  }

  // Cost ceiling: if already over budget, force cheapest allowed (but still honor floor).
  if (args.taskCostUsd >= args.policy.costCeilingUsdPerTask) {
    ruleIds.push("cost_ceiling");
    reasons.push(
      `Task cost $${args.taskCostUsd.toFixed(3)} hit ceiling $${args.policy.costCeilingUsdPerTask}`,
    );
    let cheap = args.policy.baselines.B.model;
    if (floor) cheap = ensureAtLeastTier(args.policy, cheap, floor);
    model = cheap;
    effort = defaultEffortFor(args.policy, model);
  }

  // Step-up from live signals (in case engine under-advised).
  const step = args.policy.stepUp;
  const needsStepUp =
    args.signals.failedCommandStreak >= step.failedCommandStreak ||
    args.signals.failedTestStreak >= step.failedTestStreak ||
    args.signals.sameRegionEditCount >= step.sameRegionEditCount ||
    args.signals.turnsWithoutProgress >= step.turnsWithoutProgress;

  if (needsStepUp) {
    ruleIds.push("step_up");
    const warmPreferEffort =
      args.policy.noSwitch.preferEffortChangeWhenCacheWarm &&
      args.cacheResetReason === "none";
    if (warmPreferEffort && args.currentModel === model) {
      effort = raiseEffort(effort);
      reasons.push("Step-up via effort (prefer effort when cache may be warm)");
    } else {
      model = raiseTier(args.policy, model);
      effort = raiseEffort(effort);
      reasons.push(`Step-up to ${model} / ${effort}`);
    }
    if (floor) model = ensureAtLeastTier(args.policy, model, floor);
  }

  // Step-down after clean turns.
  if (
    !needsStepUp &&
    args.signals.consecutiveCleanTurns >= args.policy.stepDown.cleanTurnsRequired
  ) {
    ruleIds.push("step_down");
    if (args.policy.noSwitch.preferEffortChangeWhenCacheWarm) {
      effort = lowerEffort(effort);
      reasons.push("Step-down prefers lowering effort first");
    }
  }

  // No-switch / switch-economics gate.
  const estimates = estimateStayVsSwitch({
    prices: args.prices,
    currentModel: args.currentModel,
    candidateModel: model,
    prefixTokens: args.prefixTokens,
    lastCallAt: args.lastCallAt,
    cacheResetReason: args.cacheResetReason,
  });

  const wouldSwitch =
    args.currentModel !== null &&
    (args.currentModel !== model || args.currentEffort !== effort);

  if (wouldSwitch && args.currentModel !== model) {
    const multiplier =
      estimates.stayUsd > 0 ? estimates.switchUsd / estimates.stayUsd : Infinity;
    const warmBlock =
      estimates.cacheWarm &&
      multiplier >= args.policy.noSwitch.blockIfWarmCacheAndSwitchCostMultiplier;

    if (warmBlock && !needsStepUp) {
      ruleIds.push("no_switch_warm_cache");
      reasons.push(
        `Blocked model switch: warm cache switch is ${multiplier.toFixed(1)}x stay cost`,
      );
      // Prefer effort-only change on same model.
      if (args.policy.noSwitch.preferEffortChangeWhenCacheWarm) {
        model = args.currentModel;
        if (args.suggestion.effort !== args.currentEffort) {
          effort = args.suggestion.effort;
          ruleIds.push("effort_change_only");
          reasons.push("Applied effort change without model switch");
        } else if (needsStepUp) {
          effort = raiseEffort(args.currentEffort ?? effort);
        } else {
          effort = args.currentEffort ?? effort;
        }
      } else {
        model = args.currentModel;
        effort = args.currentEffort ?? effort;
      }
    } else if (
      !estimates.switchPaysImmediately &&
      estimates.switchUsd - estimates.stayUsd < args.policy.noSwitch.minEstimatedSavingsUsd &&
      !needsStepUp &&
      args.cacheResetReason === "none" &&
      estimates.cacheWarm
    ) {
      // Keep model; allow effort tweak.
      ruleIds.push("no_switch_economics");
      reasons.push("Switch does not pay on this call; staying on model");
      model = args.currentModel;
      if (args.policy.noSwitch.preferEffortChangeWhenCacheWarm) {
        effort = args.suggestion.effort;
      } else {
        effort = args.currentEffort ?? effort;
      }
    } else {
      ruleIds.push("switch_allowed");
      reasons.push(
        estimates.switchPaysImmediately
          ? "Switch cheaper on this call (cold cache or cheaper model)"
          : "Switch allowed despite higher next-call cost (step-up or cold moment)",
      );
    }
  } else {
    ruleIds.push("stay_or_effort_only");
  }

  // Recompute estimates after possible model correction.
  const finalEstimates = estimateStayVsSwitch({
    prices: args.prices,
    currentModel: args.currentModel,
    candidateModel: model,
    prefixTokens: args.prefixTokens,
    lastCallAt: args.lastCallAt,
    cacheResetReason: args.cacheResetReason,
  });

  const switched = args.currentModel !== null && args.currentModel !== model;

  return {
    decision: {
      model,
      effort,
      switched,
      ruleIds,
      reasons,
      suggestion: args.suggestion,
      blockedBelowFloor,
    },
    estimates: finalEstimates,
  };
};
