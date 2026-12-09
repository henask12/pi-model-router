import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPolicy } from "./apply.ts";
import { loadPolicy, loadPrices } from "../load-config.ts";
import { emptySignals } from "../signals.ts";

const policy = loadPolicy();
const prices = loadPrices();

test("sensitive path floor cannot be undercut by engine", () => {
  const signals = emptySignals();
  signals.touchedPaths = ["src/payments/charge.ts"];
  const { decision } = applyPolicy({
    policy,
    prices,
    suggestion: {
      model: policy.tiers.T0,
      effort: "low",
      confidence: 0.9,
      reasons: ["engine wanted cheap"],
      engine: "rules",
    },
    signals,
    currentModel: policy.tiers.T0,
    currentEffort: "low",
    prefixTokens: 1000,
    lastCallAt: null,
    cacheResetReason: "subtask_start",
    taskCostUsd: 0,
    routingEnabled: true,
    pinnedOverride: null,
  });
  assert.equal(decision.model, policy.tiers.T2);
  assert.equal(decision.blockedBelowFloor, true);
  assert.ok(decision.ruleIds.includes("sensitive_path_floor"));
});

test("routing off pins to override", () => {
  const { decision } = applyPolicy({
    policy,
    prices,
    suggestion: {
      model: policy.tiers.T0,
      effort: "low",
      confidence: 1,
      reasons: [],
      engine: "rules",
    },
    signals: emptySignals(),
    currentModel: policy.tiers.T1,
    currentEffort: "medium",
    prefixTokens: 1000,
    lastCallAt: Date.now(),
    cacheResetReason: "none",
    taskCostUsd: 0,
    routingEnabled: false,
    pinnedOverride: policy.baselines.A,
  });
  assert.equal(decision.model, policy.baselines.A.model);
  assert.ok(decision.ruleIds.includes("routing_disabled_or_pinned"));
});
