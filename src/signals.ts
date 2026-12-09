import type { SessionSignals } from "./types.ts";

export const emptySignals = (): SessionSignals => ({
  turn: 0,
  failedCommandStreak: 0,
  failedTestStreak: 0,
  sameRegionEditCount: 0,
  turnsWithoutProgress: 0,
  touchedPaths: [],
  lastToolNames: [],
  lastAssistantText: "",
  lastUserText: "",
  consecutiveCleanTurns: 0,
});

const TEST_FAIL_RE =
  /\b(FAIL|FAILED|ERROR|AssertionError|tests?\s+failed|failed\s+\d+\s+tests?)\b/i;
const TEST_PASS_RE = /\b(passed|ok|tests?\s+passed|\d+\s+passed)\b/i;
const CMD_FAIL_RE = /\b(exit code[: ]+[1-9]\d*|command not found|permission denied|error:)\b/i;

export const looksLikeTestFailure = (text: string): boolean => TEST_FAIL_RE.test(text);
export const looksLikeTestPass = (text: string): boolean =>
  TEST_PASS_RE.test(text) && !TEST_FAIL_RE.test(text);
export const looksLikeCommandFailure = (text: string): boolean => CMD_FAIL_RE.test(text);

export const recordToolResult = (
  signals: SessionSignals,
  toolName: string,
  detail: string,
  pathHints: string[] = [],
): SessionSignals => {
  const next: SessionSignals = {
    ...signals,
    lastToolNames: [...signals.lastToolNames.slice(-19), toolName],
    touchedPaths: mergePaths(signals.touchedPaths, pathHints),
  };

  const isBash = toolName === "bash" || toolName === "shell" || toolName === "exec";
  const isEdit = toolName === "edit" || toolName === "write" || toolName === "apply_patch";

  if (isBash) {
    if (looksLikeTestFailure(detail)) {
      next.failedTestStreak = signals.failedTestStreak + 1;
      next.consecutiveCleanTurns = 0;
      next.turnsWithoutProgress = signals.turnsWithoutProgress + 1;
    } else if (looksLikeCommandFailure(detail)) {
      next.failedCommandStreak = signals.failedCommandStreak + 1;
      next.consecutiveCleanTurns = 0;
      next.turnsWithoutProgress = signals.turnsWithoutProgress + 1;
    } else if (looksLikeTestPass(detail)) {
      next.failedTestStreak = 0;
      next.failedCommandStreak = 0;
      next.consecutiveCleanTurns = signals.consecutiveCleanTurns + 1;
      next.turnsWithoutProgress = 0;
    }
  }

  if (isEdit && pathHints.length > 0) {
    const region = pathHints[0]!;
    const recentEdits = signals.touchedPaths.filter((p) => p === region).length;
    next.sameRegionEditCount = recentEdits + 1;
    if (next.sameRegionEditCount >= 2) {
      next.turnsWithoutProgress = signals.turnsWithoutProgress + 1;
      next.consecutiveCleanTurns = 0;
    }
  }

  return next;
};

export const recordTurnBoundary = (signals: SessionSignals, progressed: boolean): SessionSignals => ({
  ...signals,
  turn: signals.turn + 1,
  turnsWithoutProgress: progressed ? 0 : signals.turnsWithoutProgress + 1,
  consecutiveCleanTurns: progressed
    ? signals.consecutiveCleanTurns + 1
    : 0,
});

const mergePaths = (existing: string[], extra: string[]): string[] => {
  const out = [...existing];
  for (const p of extra) {
    const n = p.replaceAll("\\", "/");
    out.push(n);
  }
  return out.slice(-50);
};

export const extractPathsFromArgs = (args: Record<string, unknown> | undefined): string[] => {
  if (!args) return [];
  const keys = ["path", "file_path", "filePath", "filename", "target"];
  const found: string[] = [];
  for (const key of keys) {
    const value = args[key];
    if (typeof value === "string" && value.trim()) found.push(value.trim());
  }
  return found;
};
