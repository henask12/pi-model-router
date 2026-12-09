/**
 * Pi Routed Harness — model router extension.
 *
 * Own parts: policy separation, rules engine, switch pricing, per-call + sub-task
 * routing, traces, /route UX, receipts, kill-switch.
 * Inspired by / credited: pi-jev-router (MIT) for hosted-chooser wiring ideas;
 * Pi examples/extensions/subagent for fresh-context sub-tasks.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { RoutedHarnessRouter } from "./src/router.ts";
import {
  extractPathsFromArgs,
  recordToolResult,
  recordTurnBoundary,
} from "./src/signals.ts";
import { buildSubtaskSpec } from "./src/subtask.ts";
import type { EffortLevel, ModelRef, UsageReport } from "./src/types.ts";

const parseModelRef = (ref: ModelRef): { provider: string; id: string } | null => {
  const i = ref.indexOf("/");
  if (i <= 0) return null;
  return { provider: ref.slice(0, i), id: ref.slice(i + 1) };
};

const estimatePrefixTokens = (ctx: ExtensionContext): number => {
  try {
    const usage = (
      ctx as ExtensionContext & {
        getContextUsage?: () => { tokens?: number; contextTokens?: number } | null;
      }
    ).getContextUsage?.();
    if (usage?.tokens && usage.tokens > 0) return usage.tokens;
    if (usage?.contextTokens && usage.contextTokens > 0) return usage.contextTokens;
  } catch {
    // ignore
  }
  return 4000;
};

const extractUsage = (message: unknown): UsageReport | null => {
  if (!message || typeof message !== "object") return null;
  const usage = (message as { usage?: Record<string, unknown> }).usage;
  if (!usage) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    input: num(usage.input),
    output: num(usage.output),
    cacheRead: num(usage.cacheRead ?? usage.cache_read_input_tokens),
    cacheWrite: num(usage.cacheWrite ?? usage.cache_creation_input_tokens),
    totalTokens: num(usage.totalTokens) || undefined,
  };
};

export default function routedHarness(pi: ExtensionAPI): void {
  const router = new RoutedHarnessRouter();
  let lastUserText = "";
  let deciding = false;

  const applyModel = async (ctx: ExtensionContext, model: ModelRef, effort: EffortLevel) => {
    const parsed = parseModelRef(model);
    if (!parsed) {
      ctx.ui.notify(`Routed Harness: bad model ref ${model}`, "error");
      return false;
    }
    const found = ctx.modelRegistry.find(parsed.provider, parsed.id);
    if (!found) {
      ctx.ui.notify(
        `Routed Harness: model ${model} not in registry. Adjust policy/policy.v1.json to models you have logged in.`,
        "warning",
      );
      return false;
    }
    if (!ctx.modelRegistry.hasConfiguredAuth(found)) {
      ctx.ui.notify(`Routed Harness: no auth for ${model}. Run /login ${parsed.provider}.`, "error");
      return false;
    }
    const ok = await pi.setModel(found);
    if (!ok) {
      ctx.ui.notify(`Routed Harness: setModel failed for ${model}`, "error");
      return false;
    }
    try {
      pi.setThinkingLevel(effort as Parameters<typeof pi.setThinkingLevel>[0]);
    } catch {
      // Model may not support this effort; keep going.
    }
    return true;
  };

  const runDecision = async (
    ctx: ExtensionContext,
    level: "call" | "subtask",
    taskText: string,
    subtaskSpec?: string,
  ) => {
    if (deciding) return;
    deciding = true;
    try {
      const prefixTokens = estimatePrefixTokens(ctx);
      const record = await router.decide({
        level,
        prefixTokens,
        taskText,
        subtaskSpec,
      });

      const current = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : null;
      if (current !== record.decision.model || router.state.currentEffort !== record.decision.effort) {
        await applyModel(ctx, record.decision.model, record.decision.effort);
      }

      pi.appendEntry("routed-harness-decision", {
        model: record.decision.model,
        effort: record.decision.effort,
        switched: record.decision.switched,
        rules: record.policyRuleIds,
        stayUsd: record.estimates.stayUsd,
        switchUsd: record.estimates.switchUsd,
        cacheWarm: record.estimates.cacheWarm,
      });
    } finally {
      deciding = false;
    }
  };

  pi.on("session_start", async (_event, ctx) => {
    const banner = router.state.enabled
      ? `Routed Harness on (engine=${router.policy.engine}, policy v${router.policy.version})`
      : "Routed Harness off (pinned)";
    ctx.ui.notify(banner, "info");
  });

  pi.on("session_compact", async () => {
    router.markCompaction();
  });

  pi.on("before_agent_start", async (event, ctx) => {
    const prompt =
      typeof (event as { prompt?: string }).prompt === "string"
        ? (event as { prompt: string }).prompt
        : lastUserText;
    if (prompt) lastUserText = prompt;
    // Path-like tokens in the ticket (e.g. payments/) count toward floors before tools run.
    const pathHints = [
      ...`${lastUserText}\n${prompt ?? ""}`.matchAll(
        /(?:^|[\s`"'(])((?:[\w.-]+\/)+[\w.-]+)/g,
      ),
    ].map((m) => m[1]!.replaceAll("\\", "/"));
    router.state.signals = {
      ...router.state.signals,
      lastUserText: lastUserText,
      touchedPaths: [...router.state.signals.touchedPaths, ...pathHints].slice(-50),
    };
    await runDecision(ctx, "call", lastUserText || prompt || "");
  });

  pi.on("message_end", async (event) => {
    const message = (event as { message?: unknown }).message;
    if (!message || typeof message !== "object") return;
    const role = (message as { role?: string }).role;
    if (role === "user") {
      const content = (message as { content?: unknown }).content;
      if (typeof content === "string") lastUserText = content;
      else if (Array.isArray(content)) {
        lastUserText = content
          .map((part) =>
            part && typeof part === "object" && "text" in part
              ? String((part as { text: unknown }).text)
              : "",
          )
          .join("\n");
      }
      router.state.signals.lastUserText = lastUserText;
    }
    if (role === "assistant") {
      const usage = extractUsage(message);
      if (usage) router.recordUsage(usage);
      const content = (message as { content?: unknown }).content;
      if (typeof content === "string") {
        router.state.signals.lastAssistantText = content.slice(0, 2000);
      }
    }
  });

  pi.on("tool_execution_end", async (event) => {
    const toolName = String((event as { toolName?: string }).toolName ?? "tool");
    const args = (event as { args?: Record<string, unknown> }).args;
    const result = (event as { result?: unknown }).result;
    const detail =
      typeof result === "string"
        ? result
        : result && typeof result === "object"
          ? JSON.stringify(result).slice(0, 4000)
          : "";
    const paths = extractPathsFromArgs(args);
    router.state.signals = recordToolResult(router.state.signals, toolName, detail, paths);
  });

  pi.on("turn_end", async () => {
    const progressed =
      router.state.signals.failedCommandStreak === 0 &&
      router.state.signals.failedTestStreak === 0;
    router.state.signals = recordTurnBoundary(router.state.signals, progressed);
  });

  pi.on("agent_settled", async (_event, ctx) => {
    const text = router.receiptText();
    ctx.ui.notify(text.split("\n")[0] + " — /route receipt", "info");
    const outDir = process.env.ROUTED_HARNESS_RECEIPT_DIR ?? join(process.cwd(), "runs");
    try {
      mkdirSync(outDir, { recursive: true });
      const id = process.env.ROUTED_HARNESS_TASK_ID ?? router.sessionFingerprint();
      writeFileSync(join(outDir, `${id}.receipt.txt`), text, "utf8");
    } catch {
      // non-fatal
    }
  });

  pi.registerCommand("route", {
    description:
      "Routed Harness: show decisions, receipt, on/off. Usage: /route | /route receipt | /route off | /route on | /route engine rules|jev",
    handler: async (args, ctx) => {
      const parts = (args ?? "").trim().split(/\s+/).filter(Boolean);
      const cmd = (parts[0] ?? "explain").toLowerCase();

      if (cmd === "off") {
        router.disable(router.policy.baselines.A);
        await applyModel(
          ctx,
          router.policy.baselines.A.model,
          router.policy.baselines.A.effort,
        );
        ctx.ui.notify(
          `Routing OFF. Pinned to ${router.policy.baselines.A.model} @ ${router.policy.baselines.A.effort}`,
          "info",
        );
        return;
      }

      if (cmd === "on") {
        router.enable();
        ctx.ui.notify(`Routing ON (engine=${router.policy.engine})`, "info");
        return;
      }

      if (cmd === "receipt") {
        console.log(router.receiptText());
        ctx.ui.notify("Receipt printed to console / runs/*.receipt.txt", "info");
        return;
      }

      if (cmd === "engine") {
        const name = parts[1];
        if (name !== "rules" && name !== "jev") {
          ctx.ui.notify("Usage: /route engine rules|jev", "error");
          return;
        }
        router.setEngine(name);
        ctx.ui.notify(`Engine set to ${name} (policy file unchanged)`, "info");
        return;
      }

      if (cmd === "subtask-spec") {
        const goal = parts.slice(1).join(" ") || lastUserText || "Complete the delegated work";
        const spec = buildSubtaskSpec({
          goal,
          touchedPaths: router.state.signals.touchedPaths,
          parentSignals: router.policy.subtask.includeParentSignals
            ? router.state.signals
            : undefined,
          successCriteria: ["Return a concise result", "Do not require parent transcript"],
        });
        router.markSubtaskStart();
        console.log(spec);
        ctx.ui.notify(
          "Sub-task spec printed. Child gets this written brief (fresh context), not full history.",
          "info",
        );
        await runDecision(ctx, "subtask", lastUserText, spec);
        return;
      }

      console.log(router.explainLatest(8));
      console.log(
        `\nRouting ${router.state.enabled && !router.state.pinnedOverride ? "ENABLED" : "DISABLED"} | switches=${router.state.switchCount} | policy v${router.policy.version}`,
      );
      ctx.ui.notify("Latest routing decisions printed. Try /route receipt or /route off", "info");
    },
  });
}
