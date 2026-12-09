import assert from "node:assert/strict";
import { test } from "node:test";
import { RulesEngine } from "./rules.ts";
import { loadPolicy } from "../load-config.ts";
import { emptySignals } from "../signals.ts";

test("rules engine suggests higher tier for architecture keywords", async () => {
  const engine = new RulesEngine(loadPolicy());
  const suggestion = await engine.suggest({
    level: "call",
    signals: emptySignals(),
    currentModel: null,
    currentEffort: null,
    prefixTokens: 1000,
    taskText: "Design a distributed architecture for the payment ledger",
  });
  assert.equal(suggestion.engine, "rules");
  assert.equal(suggestion.model, loadPolicy().tiers.T2);
  assert.ok(suggestion.confidence > 0.5);
});

test("rules engine steps up on failed tests", async () => {
  const policy = loadPolicy();
  const engine = new RulesEngine(policy);
  const signals = emptySignals();
  signals.failedTestStreak = 2;
  const suggestion = await engine.suggest({
    level: "call",
    signals,
    currentModel: policy.tiers.T0,
    currentEffort: "low",
    prefixTokens: 2000,
    taskText: "fix the bug",
  });
  assert.ok(
    suggestion.model === policy.tiers.T1 || suggestion.model === policy.tiers.T2,
  );
});
