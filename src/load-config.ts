import { readFileSync } from "node:fs";
import { policyPath, pricesPath } from "./paths.ts";
import type { PolicyConfig, PriceTable } from "./types.ts";

export const loadPolicy = (path = policyPath): PolicyConfig => {
  const raw = JSON.parse(readFileSync(path, "utf8")) as PolicyConfig;
  if (!raw.version || !Array.isArray(raw.allowedModels) || raw.allowedModels.length < 2) {
    throw new Error("policy.v1.json must declare version and at least two allowedModels");
  }
  if (raw.engine !== "rules" && raw.engine !== "jev") {
    throw new Error(`Unsupported engine: ${String(raw.engine)}`);
  }
  return raw;
};

export const loadPrices = (path = pricesPath): PriceTable => {
  const raw = JSON.parse(readFileSync(path, "utf8")) as PriceTable;
  if (!raw.models || Object.keys(raw.models).length === 0) {
    throw new Error("prices.v1.json must declare models");
  }
  return raw;
};
