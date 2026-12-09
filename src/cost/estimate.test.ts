import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateStayVsSwitch } from "./estimate.ts";
import type { PriceTable } from "../types.ts";

const prices: PriceTable = {
  asOf: "2026-12-08",
  models: {
    "anthropic/claude-opus-4-5": {
      provider: "anthropic",
      inputPerMTok: 5,
      outputPerMTok: 25,
      cacheReadPerMTok: 0.25,
      cacheWritePerMTok: 6.25,
      cacheTtlSeconds: 300,
    },
    "anthropic/claude-haiku-4-5": {
      provider: "anthropic",
      inputPerMTok: 1,
      outputPerMTok: 5,
      cacheReadPerMTok: 0.1,
      cacheWritePerMTok: 1.25,
      cacheTtlSeconds: 300,
    },
  },
};

test("warm stay is cheaper than switch on long prefix", () => {
  const est = estimateStayVsSwitch({
    prices,
    currentModel: "anthropic/claude-opus-4-5",
    candidateModel: "anthropic/claude-haiku-4-5",
    prefixTokens: 60_000,
    lastCallAt: Date.now() - 5_000,
    cacheResetReason: "none",
    assumedOutputTokens: 0,
  });
  assert.equal(est.cacheWarm, true);
  assert.ok(est.switchUsd > est.stayUsd);
  assert.equal(est.switchPaysImmediately, false);
});

test("compaction makes cache cold so switch can pay", () => {
  const est = estimateStayVsSwitch({
    prices,
    currentModel: "anthropic/claude-opus-4-5",
    candidateModel: "anthropic/claude-haiku-4-5",
    prefixTokens: 60_000,
    lastCallAt: Date.now() - 5_000,
    cacheResetReason: "compaction",
    assumedOutputTokens: 0,
  });
  assert.equal(est.cacheWarm, false);
  assert.ok(est.notes.some((n) => n.includes("compaction")));
});
