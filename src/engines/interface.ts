import type { EngineInput, EngineName, Suggestion } from "../types.ts";

export interface DecisionEngine {
  readonly name: EngineName;
  suggest(input: EngineInput): Promise<Suggestion>;
}
