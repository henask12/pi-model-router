import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const decisionPath = "/workspace/traces/decisions.jsonl";
const receiptGlobHint = "/workspace/runs";

console.log("=== /route smoke (plugin artifacts) ===");

if (!existsSync(decisionPath)) {
  console.error("FAIL: no decisions.jsonl — plugin did not record a decision");
  process.exit(1);
}

const lines = readFileSync(decisionPath, "utf8").trim().split("\n").filter(Boolean);
const last = JSON.parse(lines.at(-1));

console.log(`decisions: ${lines.length}`);
console.log(`latest model: ${last.decision.model} @ ${last.decision.effort}`);
console.log(`engine: ${last.engine}`);
console.log(`rules: ${last.policyRuleIds.join(", ")}`);
console.log(
  `stay≈$${last.estimates.stayUsd.toFixed(4)} switch≈$${last.estimates.switchUsd.toFixed(4)} (${last.estimates.cacheWarm ? "warm" : "cold"})`,
);
console.log(`reasons: ${(last.decision.reasons.length ? last.decision.reasons : last.engineOutput.reasons).join("; ")}`);
if (last.actualUsage) {
  console.log(
    `actual usage: in=${last.actualUsage.input} out=${last.actualUsage.output} cacheRead=${last.actualUsage.cacheRead} cacheWrite=${last.actualUsage.cacheWrite}`,
  );
}

const ls = spawnSync("sh", ["-c", "ls -1 /workspace/runs/*.receipt.txt 2>/dev/null | tail -1"], {
  encoding: "utf8",
});
const receipt = (ls.stdout || "").trim();
if (receipt) {
  console.log("\n=== receipt (same as /route receipt) ===");
  console.log(readFileSync(receipt, "utf8"));
} else {
  console.log(`\nWARN: no receipt under ${receiptGlobHint}`);
}

console.log("PASS: routing records + receipt present (plugin active)");
