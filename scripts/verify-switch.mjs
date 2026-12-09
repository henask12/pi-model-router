/**
 * Force a step-up style decision path and print whether setModel targets differ.
 * Run inside the container: node /workspace/scripts/verify-switch.mjs
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";

const before = spawnSync(
  "pi",
  ["-p", "--no-session", "--provider", "groq", "--model", "openai/gpt-oss-20b", "Reply with exactly BEFORE"],
  { encoding: "utf8" },
);
console.log("before exit", before.status);
console.log((before.stdout || before.stderr || "").trim().slice(0, 200));

// Prompt that rules engine maps toward T2 (architecture / payment keywords).
const after = spawnSync(
  "pi",
  [
    "-p",
    "--no-session",
    "--provider",
    "groq",
    "--model",
    "openai/gpt-oss-20b",
    "Design a distributed architecture for the payment ledger under payments/ and auth/. Reply with exactly AFTER",
  ],
  { encoding: "utf8" },
);
console.log("after exit", after.status);
console.log((after.stdout || after.stderr || "").trim().slice(0, 200));

const lines = readFileSync("/workspace/traces/decisions.jsonl", "utf8")
  .trim()
  .split("\n")
  .filter(Boolean)
  .slice(-6)
  .map((l) => JSON.parse(l));

for (const d of lines) {
  console.log(
    `${d.ts} → ${d.decision.model} switched=${d.decision.switched} rules=${d.policyRuleIds.join("|")} reasons=${(d.decision.reasons[0] || d.engineOutput.reasons[0] || "").slice(0, 80)}`,
  );
}

const last = lines.at(-1);
const ok =
  last &&
  (String(last.decision.model).includes("ultra") ||
    String(last.decision.model).includes("nemotron") ||
    last.engineOutput.reasons.some((r) => /Hard|payment|architect|Sensitive|T2|step/i.test(r)));
console.log(ok ? "PASS: latest decision reflects hard/sensitive routing advice" : "CHECK: inspect decisions above");
