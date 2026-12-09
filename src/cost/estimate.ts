import type { CostEstimate, ModelRef, PriceTable } from "../types.ts";

const perToken = (perMTok: number): number => perMTok / 1_000_000;

export const isCacheWarm = (
  prices: PriceTable,
  model: ModelRef | null,
  lastCallAt: number | null,
  now = Date.now(),
  forceCold = false,
): boolean => {
  if (forceCold || !model || lastCallAt === null) return false;
  const ttl = prices.models[model]?.cacheTtlSeconds ?? 300;
  return (now - lastCallAt) / 1000 < ttl;
};

/**
 * Estimate next-call input cost if we stay vs switch.
 * Stay: warm cache => prefix * cacheRead; cold => prefix * input (+ write if provider bills write on miss).
 * Switch: always rebuilds cache on the new model => prefix * cacheWrite (or input if no write price).
 */
export const estimateStayVsSwitch = (args: {
  prices: PriceTable;
  currentModel: ModelRef | null;
  candidateModel: ModelRef;
  prefixTokens: number;
  lastCallAt: number | null;
  cacheResetReason: "none" | "compaction" | "idle" | "model_switch" | "subtask_start";
  assumedOutputTokens?: number;
}): CostEstimate => {
  const {
    prices,
    currentModel,
    candidateModel,
    prefixTokens,
    lastCallAt,
    cacheResetReason,
    assumedOutputTokens = 800,
  } = args;

  const notes: string[] = [];
  const forceCold =
    cacheResetReason === "compaction" ||
    cacheResetReason === "subtask_start" ||
    cacheResetReason === "model_switch";

  const warm = isCacheWarm(prices, currentModel, lastCallAt, Date.now(), forceCold);
  const secondsSinceLastCall =
    lastCallAt === null ? null : (Date.now() - lastCallAt) / 1000;

  if (forceCold) {
    notes.push(`Treating cache as cold because of ${cacheResetReason}.`);
  } else if (!warm) {
    notes.push("Cache considered cold (idle past TTL or no prior call).");
  } else {
    notes.push("Cache considered warm; stay path prices as cache read.");
  }

  const stayModel = currentModel && prices.models[currentModel] ? currentModel : candidateModel;
  const stayPrice = prices.models[stayModel];
  const switchPrice = prices.models[candidateModel];

  if (!stayPrice || !switchPrice) {
    notes.push("Missing price row; estimates fall back to zero.");
    return {
      prefixTokens,
      cacheWarm: warm,
      secondsSinceLastCall,
      stayUsd: 0,
      switchUsd: 0,
      switchPaysImmediately: false,
      notes,
    };
  }

  const stayInput = warm
    ? prefixTokens * perToken(stayPrice.cacheReadPerMTok)
    : prefixTokens * perToken(stayPrice.inputPerMTok) +
      prefixTokens * perToken(stayPrice.cacheWritePerMTok - stayPrice.inputPerMTok);

  // Cold stay still pays base input; write premium approximated as (write - input) when write > input.
  const stayOutput = assumedOutputTokens * perToken(stayPrice.outputPerMTok);
  const stayUsd = Math.max(0, stayInput) + stayOutput;

  const sameModel = currentModel === candidateModel;
  let switchUsd: number;
  if (sameModel) {
    switchUsd = stayUsd;
    notes.push("Candidate equals current model; switch cost equals stay.");
  } else {
    // New model cannot read old cache: pay cache write (or full input) on the candidate.
    const switchInput =
      prefixTokens * perToken(switchPrice.cacheWritePerMTok || switchPrice.inputPerMTok);
    const switchOutput = assumedOutputTokens * perToken(switchPrice.outputPerMTok);
    switchUsd = switchInput + switchOutput;
    notes.push(
      `Switch rebuilds ${prefixTokens} prefix tokens on ${candidateModel} at cache-write rates.`,
    );
  }

  const switchPaysImmediately = switchUsd < stayUsd;
  if (!switchPaysImmediately && !sameModel) {
    notes.push(
      `Switch costs more on this call ($${switchUsd.toFixed(4)} vs stay $${stayUsd.toFixed(4)}); pays back only on later calls.`,
    );
  }

  return {
    prefixTokens,
    cacheWarm: warm,
    secondsSinceLastCall,
    stayUsd,
    switchUsd,
    switchPaysImmediately,
    notes,
  };
};

export const usageToUsd = (
  prices: PriceTable,
  model: ModelRef,
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number },
): number => {
  const row = prices.models[model];
  if (!row) return 0;
  return (
    usage.input * perToken(row.inputPerMTok) +
    usage.output * perToken(row.outputPerMTok) +
    usage.cacheRead * perToken(row.cacheReadPerMTok) +
    usage.cacheWrite * perToken(row.cacheWritePerMTok)
  );
};
