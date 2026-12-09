# Sources (mechanisms)

| Alias | Mechanism | Where documented / observed |
|-------|-----------|-----------------------------|
| Prompt caching prices A | Cache read fraction vs write premium; warm switch can multiply next-call cost | Anthropic prompt caching / pricing docs (opened for course brief) |
| Prompt caching prices B | Provider cache TTL / pricing differs | OpenAI prompt caching docs |
| Pi extensions | `setModel`, `session_compact`, commands | https://docs.pi.dev/latest/extensions |
| Compaction = cache reset | Pi compaction rewrites context; our plugin marks cold | Observed: `index.ts` `session_compact` → `markCompaction()`; DESIGN.md |
| Step-up bypasses warm no-switch | `needsStepUp` skips warm-cache block | Observed in `src/policy/apply.ts` |
| Stay/switch estimator | Prefix × rates; warm stay vs switch write | `src/cost/estimate.ts` + unit tests |
| Jev injection report 2026 | Ticket text steers chooser (~73.5% in cited eval) | Pulumi / course brief alias |
| Rules text heuristics | “typo/docs/lint” → T0 advice | Observed: `src/engines/rules.ts` |
| OpenRouter free limits | ~50 free req/day, 20/min | https://openrouter.ai/docs/api_reference/limits |
| Free pool smoke | Nemotron nano/ultra `:free`, Groq gpt-oss-20b, Gemini 3.5 flash-lite | Observed 2026-12-08 in `routingai-pi` container |
