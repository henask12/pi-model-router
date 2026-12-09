import type { DecisionEngine } from "./interface.ts";
import type { EngineInput, EffortLevel, ModelRef, PolicyConfig, Suggestion } from "../types.ts";
import { defaultEffortFor } from "../tier.ts";
import { RulesEngine } from "./rules.ts";

/**
 * Hosted decision engine (Jev-style).
 * Uses Vercel AI Gateway + TypeSafe Jev when AI_GATEWAY_API_KEY (or login) is available.
 * On any failure, falls back to RulesEngine advice and labels the source.
 *
 * This is intentionally thinner than pi-jev-router: it only suggests; it never pins a session.
 * Credit: pattern inspired by pi-jev-router (MIT) — see README.
 */
export class JevEngine implements DecisionEngine {
  readonly name = "jev" as const;
  private readonly policy: PolicyConfig;
  private readonly getApiKey: () => string | undefined;
  private readonly fallback: RulesEngine;

  constructor(
    policy: PolicyConfig,
    getApiKey: () => string | undefined = () =>
      process.env.AI_GATEWAY_API_KEY ?? process.env.VERCEL_AI_GATEWAY_API_KEY,
  ) {
    this.policy = policy;
    this.getApiKey = getApiKey;
    this.fallback = new RulesEngine(policy);
  }

  async suggest(input: EngineInput): Promise<Suggestion> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      const base = await this.fallback.suggest(input);
      return {
        ...base,
        engine: "jev",
        confidence: Math.min(base.confidence, 0.4),
        reasons: [
          ...base.reasons,
          "Jev unavailable (no AI_GATEWAY_API_KEY); used rules fallback",
        ],
      };
    }

    try {
      const choice = await callJevChoice({
        apiKey,
        models: this.policy.allowedModels,
        taskText: truncate(input.taskText || input.subtaskSpec || "", 6000),
        signals: summarizeSignals(input),
      });
      if (!choice || !this.policy.allowedModels.includes(choice.model)) {
        throw new Error("Jev returned a model outside the allowed pool");
      }
      const effort: EffortLevel =
        choice.effort ?? defaultEffortFor(this.policy, choice.model);
      return {
        model: choice.model,
        effort,
        confidence: choice.confidence ?? 0.7,
        reasons: choice.reasons?.length
          ? choice.reasons
          : ["Jev hosted choice"],
        engine: "jev",
      };
    } catch (error) {
      const base = await this.fallback.suggest(input);
      const message = error instanceof Error ? error.message : "Jev error";
      return {
        ...base,
        engine: "jev",
        confidence: Math.min(base.confidence, 0.45),
        reasons: [...base.reasons, `Jev failed (${message}); used rules fallback`],
      };
    }
  }
}

type JevChoice = {
  model: ModelRef;
  effort?: EffortLevel;
  confidence?: number;
  reasons?: string[];
};

const summarizeSignals = (input: EngineInput): string => {
  const s = input.signals;
  return [
    `turn=${s.turn}`,
    `failedCommandStreak=${s.failedCommandStreak}`,
    `failedTestStreak=${s.failedTestStreak}`,
    `sameRegionEditCount=${s.sameRegionEditCount}`,
    `turnsWithoutProgress=${s.turnsWithoutProgress}`,
    `paths=${s.touchedPaths.slice(-5).join(",")}`,
    `level=${input.level}`,
  ].join("; ");
};

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max)}…`;

/**
 * Minimal Choice-style request. If the gateway API shape differs in your account,
 * replace this function — policy and the rest of the plugin stay unchanged.
 */
const callJevChoice = async (args: {
  apiKey: string;
  models: ModelRef[];
  taskText: string;
  signals: string;
}): Promise<JevChoice> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    // OpenAI-compatible chat against gateway; instruct a JSON object only.
    const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${args.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "typesafe-ai/jev",
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              "You are a model router. Reply with JSON only: {\"model\":\"provider/id\",\"effort\":\"low|medium|high\",\"confidence\":0-1,\"reasons\":[\"...\"]}. Pick the cheapest sufficient model from the allowed list.",
          },
          {
            role: "user",
            content: JSON.stringify({
              allowedModels: args.models,
              task: args.taskText,
              sessionSignals: args.signals,
            }),
          },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = body.choices?.[0]?.message?.content ?? "";
    const json = extractJson(content);
    if (!json || typeof json.model !== "string") {
      throw new Error("Could not parse Jev JSON");
    }
    return {
      model: json.model,
      effort: json.effort as EffortLevel | undefined,
      confidence: typeof json.confidence === "number" ? json.confidence : undefined,
      reasons: Array.isArray(json.reasons)
        ? json.reasons.filter((r): r is string => typeof r === "string")
        : undefined,
    };
  } finally {
    clearTimeout(timer);
  }
};

const extractJson = (text: string): Record<string, unknown> | null => {
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
};
