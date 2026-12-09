import type { SessionSignals } from "./types.ts";

/**
 * Spec for a child Pi process / subagent with a fresh context.
 * Parent history is NOT copied — only this written brief.
 */
export const buildSubtaskSpec = (args: {
  goal: string;
  constraints?: string[];
  touchedPaths?: string[];
  parentSignals?: SessionSignals;
  successCriteria?: string[];
}): string => {
  const lines: string[] = [
    "# Sub-task specification",
    "",
    "## Goal",
    args.goal.trim(),
    "",
  ];

  if (args.constraints?.length) {
    lines.push("## Constraints");
    for (const c of args.constraints) lines.push(`- ${c}`);
    lines.push("");
  }

  if (args.touchedPaths?.length) {
    lines.push("## Relevant paths");
    for (const p of args.touchedPaths.slice(-20)) lines.push(`- ${p}`);
    lines.push("");
  }

  if (args.parentSignals) {
    const s = args.parentSignals;
    lines.push("## Parent session signals (compressed)");
    lines.push(
      `- turn=${s.turn}; failedCommandStreak=${s.failedCommandStreak}; failedTestStreak=${s.failedTestStreak}; sameRegionEditCount=${s.sameRegionEditCount}; turnsWithoutProgress=${s.turnsWithoutProgress}`,
    );
    lines.push("");
  }

  if (args.successCriteria?.length) {
    lines.push("## Success criteria");
    for (const c of args.successCriteria) lines.push(`- ${c}`);
    lines.push("");
  }

  lines.push(
    "## Context integrity note",
    "You do not have the parent transcript. Do not rediscover blindly: use the paths and criteria above.",
    "A model switch drops prior-model thinking blocks; treat this as a cold cache.",
  );

  return lines.join("\n");
};
