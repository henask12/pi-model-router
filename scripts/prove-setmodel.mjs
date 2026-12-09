/**
 * Prove whether pi.setModel from the plugin takes effect on the next LLM call.
 * Run inside routingai-pi: node /workspace/scripts/prove-setmodel.mjs
 *
 * Method: two sequential -p runs are separate processes (weak). Prefer the
 * in-extension path: this script only documents decision targets. For a true
 * proof, inspect Harbor/Pi trajectory model ids after a step-up inside one session.
 */
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const run = (prompt) => {
  const r = spawnSync(
    "pi",
    ["-p", "--no-session", "--verbose", prompt],
    { encoding: "utf8", env: process.env },
  );
  return {
    status: r.status,
    out: `${r.stdout || ""}\n${r.stderr || ""}`,
  };
};

console.log("=== call 1: trivial (expect T0/T1) ===");
const a = run("Reply with exactly ONE");
console.log("exit", a.status);

console.log("=== call 2: payments path + architecture (expect T2 floor/advice) ===");
const b = run(
  "Design distributed architecture for payments/ledger and auth/session. Reply with exactly TWO",
);
console.log("exit", b.status);

const lines = readFileSync("/workspace/traces/decisions.jsonl", "utf8")
  .trim()
  .split("\n")
  .filter(Boolean)
  .slice(-4)
  .map((l) => JSON.parse(l));

for (const d of lines) {
  console.log(
    JSON.stringify({
      model: d.decision.model,
      switched: d.decision.switched,
      blockedBelowFloor: d.decision.blockedBelowFloor,
      rules: d.policyRuleIds,
      engineModel: d.engineOutput.model,
    }),
  );
}

const last = lines.at(-1);
const expectsT2 = String(last?.decision.model || "").includes("ultra");
console.log(
  expectsT2
    ? "PASS: decision targets T2 for sensitive/hard prompt"
    : "FAIL: expected T2 decision",
);
console.log(
  "NOTE: confirming the HTTP provider actually used that model requires a single interactive session trajectory (see DESIGN.md).",
);
