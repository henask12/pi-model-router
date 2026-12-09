import { createHash } from "node:crypto";
import { applyPolicy } from "./policy/apply.ts";
import type { DecisionEngine } from "./engines/interface.ts";
import { RulesEngine } from "./engines/rules.ts";
import { JevEngine } from "./engines/jev.ts";
import { hashText } from "./hash.ts";
import { loadPolicy, loadPrices } from "./load-config.ts";
import { emptySignals } from "./signals.ts";
import { DecisionTracer } from "./tracer.ts";
import { buildReceipt, formatReceipt } from "./receipt.ts";
import type {
  DecisionRecord,
  EffortLevel,
  EngineName,
  ModelRef,
  PolicyConfig,
  PriceTable,
  RouterRuntimeState,
  UsageReport,
} from "./types.ts";

export class RoutedHarnessRouter {
  readonly policy: PolicyConfig;
  readonly prices: PriceTable;
  readonly tracer: DecisionTracer;
  state: RouterRuntimeState;
  private engine: DecisionEngine;
  private usages: Array<{ model: string; usage: UsageReport }> = [];

  constructor(opts?: {
    policy?: PolicyConfig;
    prices?: PriceTable;
    engineName?: EngineName;
    tracer?: DecisionTracer;
  }) {
    this.policy = opts?.policy ?? loadPolicy();
    this.prices = opts?.prices ?? loadPrices();
    this.tracer = opts?.tracer ?? new DecisionTracer();
    const name = opts?.engineName ?? this.policy.engine;
    this.engine = this.makeEngine(name);
    this.state = this.freshState();
  }

  private freshState(): RouterRuntimeState {
    return {
      enabled: true,
      decisions: [],
      currentModel: null,
      currentEffort: null,
      lastCallAt: null,
      cacheResetReason: "none",
      taskCostUsd: 0,
      switchCount: 0,
      pinnedOverride: null,
      signals: emptySignals(),
    };
  }

  private makeEngine(name: EngineName): DecisionEngine {
    if (name === "jev") return new JevEngine(this.policy);
    return new RulesEngine(this.policy);
  }

  setEngine(name: EngineName): void {
    this.engine = this.makeEngine(name);
  }

  disable(pin: { model: ModelRef; effort: EffortLevel } = this.policy.baselines.A): void {
    this.state.enabled = false;
    this.state.pinnedOverride = pin;
  }

  enable(): void {
    this.state.enabled = true;
    this.state.pinnedOverride = null;
  }

  markCompaction(): void {
    this.state.cacheResetReason = "compaction";
  }

  markSubtaskStart(): void {
    this.state.cacheResetReason = "subtask_start";
  }

  async decide(args: {
    level: "call" | "subtask";
    prefixTokens: number;
    taskText: string;
    subtaskSpec?: string;
    taskId?: string;
  }): Promise<DecisionRecord> {
    const suggestion = await this.engine.suggest({
      level: args.level,
      signals: this.state.signals,
      currentModel: this.state.currentModel,
      currentEffort: this.state.currentEffort,
      prefixTokens: args.prefixTokens,
      taskText: args.taskText,
      subtaskSpec: args.subtaskSpec,
    });

    const { decision, estimates } = applyPolicy({
      policy: this.policy,
      prices: this.prices,
      suggestion,
      signals: this.state.signals,
      currentModel: this.state.currentModel,
      currentEffort: this.state.currentEffort,
      prefixTokens: args.prefixTokens,
      lastCallAt: this.state.lastCallAt,
      cacheResetReason: this.state.cacheResetReason,
      taskCostUsd: this.state.taskCostUsd,
      routingEnabled: this.state.enabled,
      pinnedOverride: this.state.pinnedOverride,
    });

    const record: DecisionRecord = {
      ts: new Date().toISOString(),
      taskId: args.taskId ?? process.env.ROUTED_HARNESS_TASK_ID,
      level: args.level,
      engine: suggestion.engine,
      engineInput: {
        signals: structuredClone(this.state.signals),
        currentModel: this.state.currentModel,
        currentEffort: this.state.currentEffort,
        prefixTokens: args.prefixTokens,
        taskTextHash: hashText(args.taskText),
        subtaskSpecHash: args.subtaskSpec ? hashText(args.subtaskSpec) : undefined,
      },
      engineOutput: suggestion,
      policyRuleIds: decision.ruleIds,
      decision: {
        model: decision.model,
        effort: decision.effort,
        switched: decision.switched,
        blockedBelowFloor: decision.blockedBelowFloor,
        reasons: decision.reasons,
      },
      estimates,
      routingEnabled: this.state.enabled && !this.state.pinnedOverride,
    };

    if (decision.switched) {
      this.state.switchCount += 1;
      this.state.cacheResetReason = "model_switch";
    }

    this.state.currentModel = decision.model;
    this.state.currentEffort = decision.effort;
    this.state.lastDecision = record;
    this.state.decisions.push(record);
    this.state.pendingEstimate = estimates;
    this.tracer.write(record);

    // After a successful decide on cold reasons, clear one-shot cold markers when staying.
    if (
      !decision.switched &&
      (this.state.cacheResetReason === "compaction" ||
        this.state.cacheResetReason === "subtask_start")
    ) {
      // Keep until first call completes; cleared in recordUsage.
    }

    return record;
  }

  recordUsage(usage: UsageReport, model = this.state.currentModel): void {
    if (!model) return;
    this.usages.push({ model, usage });
    this.state.lastCallAt = Date.now();
    if (
      this.state.cacheResetReason === "compaction" ||
      this.state.cacheResetReason === "subtask_start" ||
      this.state.cacheResetReason === "model_switch"
    ) {
      this.state.cacheResetReason = "none";
    }

    const last = this.state.lastDecision;
    if (last && !last.actualUsage) {
      last.actualUsage = usage;
      // Append an updated line so graders can see estimate vs actual.
      this.tracer.write({ ...last, actualUsage: usage });
    }
  }

  explainLatest(n = 5): string {
    const rows = this.state.decisions.slice(-n);
    if (!rows.length) return "No routing decisions yet.";
    return rows
      .map((d, i) => {
        const head = `${i + 1}. ${d.decision.model} @ ${d.decision.effort}` +
          (d.decision.switched ? " (switched)" : " (stay)");
        const why = d.decision.reasons.join("; ") || d.engineOutput.reasons.join("; ");
        const money =
          `stay≈$${d.estimates.stayUsd.toFixed(4)} switch≈$${d.estimates.switchUsd.toFixed(4)}` +
          (d.estimates.cacheWarm ? " warm" : " cold");
        const rules = d.policyRuleIds.join(", ");
        return `${head}\n   engine=${d.engineOutput.engine} conf=${d.engineOutput.confidence.toFixed(2)}\n   why: ${why}\n   rules: ${rules}\n   ${money}`;
      })
      .join("\n\n");
  }

  receiptText(): string {
    return formatReceipt(
      buildReceipt({
        policy: this.policy,
        prices: this.prices,
        decisions: this.state.decisions,
        usages: this.usages,
      }),
    );
  }

  /** Stable short id for debugging. */
  sessionFingerprint(): string {
    return createHash("sha1")
      .update(String(this.state.decisions.length))
      .update(this.state.currentModel ?? "")
      .digest("hex")
      .slice(0, 8);
  }
}
