import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { defaultTraceDir } from "./paths.ts";
import type { DecisionRecord } from "./types.ts";

export class DecisionTracer {
  private readonly dir: string;
  private readonly fileName: string;

  constructor(
    dir = defaultTraceDir(),
    fileName = process.env.ROUTED_HARNESS_TRACE_FILE ?? "decisions.jsonl",
  ) {
    this.dir = dir;
    this.fileName = fileName;
  }

  get filePath(): string {
    return join(this.dir, this.fileName);
  }

  write(record: DecisionRecord): void {
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(this.filePath, `${JSON.stringify(record)}\n`, "utf8");
  }
}
