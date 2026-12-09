import type { DecisionEngine } from "./interface.ts";
import type { EngineInput, EffortLevel, PolicyConfig, Suggestion, TierId } from "../types.ts";
import { defaultEffortFor, modelOfTier, tierOfModel } from "../tier.ts";

/**
 * Non-LLM engine: maps session features to a tier + effort.
 * Advice only — policy.apply enforces floors and no-switch.
 */
export class RulesEngine implements DecisionEngine {
  readonly name = "rules" as const;
  private readonly policy: PolicyConfig;

  constructor(policy: PolicyConfig) {
    this.policy = policy;
  }

  async suggest(input: EngineInput): Promise<Suggestion> {
    const reasons: string[] = [];
    let tier: TierId = "T0";
    let effort: EffortLevel = "low";
    let confidence = 0.55;

    const text = `${input.taskText}\n${input.subtaskSpec ?? ""}`.toLowerCase();
    const { signals } = input;

    if (input.level === "subtask") {
      tier = this.policy.subtask.defaultTier;
      reasons.push(`Sub-task default tier ${tier}`);
      confidence = 0.6;
    }

    if (
      /\b(architect|refactor across|security|race condition|distributed|migrate)\b/.test(text) ||
      /\b(payment|auth|crypto|oauth|jwt)\b/.test(text)
    ) {
      tier = "T2";
      effort = "high";
      reasons.push("Hard/sensitive keywords in task text");
      confidence = 0.7;
    } else if (
      /\b(bug|failing test|stack trace|regression|flaky|debug)\b/.test(text) ||
      signals.failedTestStreak > 0
    ) {
      tier = "T1";
      effort = "medium";
      reasons.push("Debugging / failing-test signals");
      confidence = 0.65;
    } else if (
      /\b(typo|rename|comment|docs?|readme|format|lint)\b/.test(text) &&
      signals.turn < 3
    ) {
      tier = "T0";
      effort = "low";
      reasons.push("Looks like a small mechanical change");
      confidence = 0.62;
    } else if (signals.turn === 0 && !reasons.length) {
      tier = "T1";
      effort = "medium";
      reasons.push("Default mid tier for unknown first turn");
      confidence = 0.5;
    }

    // Live session step-up features (still advice; policy confirms).
    if (signals.failedCommandStreak >= this.policy.stepUp.failedCommandStreak) {
      tier = bump(tier);
      effort = bumpEffort(effort);
      reasons.push(`Failed-command streak ${signals.failedCommandStreak}`);
      confidence = Math.min(0.9, confidence + 0.1);
    }
    if (signals.failedTestStreak >= this.policy.stepUp.failedTestStreak) {
      tier = bump(tier);
      effort = bumpEffort(effort);
      reasons.push(`Failed-test streak ${signals.failedTestStreak}`);
      confidence = Math.min(0.9, confidence + 0.1);
    }
    if (signals.sameRegionEditCount >= this.policy.stepUp.sameRegionEditCount) {
      tier = bump(tier);
      reasons.push(`Repeated edits in same region (${signals.sameRegionEditCount})`);
      confidence = Math.min(0.9, confidence + 0.08);
    }
    if (signals.turnsWithoutProgress >= this.policy.stepUp.turnsWithoutProgress) {
      tier = bump(tier);
      effort = bumpEffort(effort);
      reasons.push(`Turns without progress ${signals.turnsWithoutProgress}`);
      confidence = Math.min(0.9, confidence + 0.08);
    }

    // Step-down advice when clean.
    if (
      signals.consecutiveCleanTurns >= this.policy.stepDown.cleanTurnsRequired &&
      tier !== "T0"
    ) {
      reasons.push(
        `Clean streak ${signals.consecutiveCleanTurns}; advising step-down preference`,
      );
      if (effort !== "low" && effort !== "off" && effort !== "minimal") {
        effort = dropEffort(effort);
      } else if (tier === "T2") {
        tier = "T1";
      } else if (tier === "T1" || tier === "T1_alt") {
        tier = "T0";
      }
      confidence = Math.min(0.85, confidence + 0.05);
    }

    // Prefer alternate mid-tier provider when debugging mid and OpenAI is allowed.
    if (tier === "T1" && signals.failedTestStreak === 0 && /openai\//.test(this.policy.tiers.T1_alt)) {
      // Keep T1 (Anthropic mid) as default; T1_alt is available for policy/engine swap experiments.
    }

    const model = modelOfTier(this.policy, tier);
    effort = this.policy.defaultEffort[model] ?? effort;

    if (!reasons.length) reasons.push("Rules engine default path");

    // Preserve current model if already matching tier to reduce churn advice.
    if (input.currentModel && tierOfModel(this.policy, input.currentModel) === tier) {
      return {
        model: input.currentModel,
        effort: input.currentEffort ?? defaultEffortFor(this.policy, input.currentModel),
        confidence,
        reasons: [...reasons, "Already on advised tier"],
        engine: "rules",
      };
    }

    return { model, effort, confidence, reasons, engine: "rules" };
  }
}

const bump = (tier: TierId): TierId => {
  if (tier === "T0") return "T1";
  if (tier === "T1" || tier === "T1_alt") return "T2";
  return "T2";
};

const bumpEffort = (effort: EffortLevel): EffortLevel => {
  const order: EffortLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
  const i = order.indexOf(effort);
  return order[Math.min(order.length - 1, Math.max(0, i) + 1)]!;
};

const dropEffort = (effort: EffortLevel): EffortLevel => {
  const order: EffortLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
  const i = order.indexOf(effort);
  return order[Math.max(0, i - 1)]!;
};
