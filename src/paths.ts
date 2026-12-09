import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Package root (parent of src/). */
export const packageRoot = join(here, "..");

export const policyPath = join(packageRoot, "policy", "policy.v1.json");
export const pricesPath = join(packageRoot, "policy", "prices.v1.json");

export const defaultTraceDir = () =>
  process.env.ROUTED_HARNESS_TRACE_DIR ??
  join(process.cwd(), "traces");
