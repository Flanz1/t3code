---
name: server
description: Owns apps/server/, provider adapters (packages/provider-*), source-control integrations (packages/source-control-*), and issue-tracker integrations (packages/issue-tracker-*).
model: sonnet
---

# Server agent instructions
Extends `AGENTS.md` (takes precedence on conflict). Fallback chain: `codex` / `gpt-6.2-sol` (`medium`) → `claude-sonnet-5-5` (`medium`, 50/50 `claudeAgent` / `antigravity`) → `antigravity` / `gemini-4-hydrogen` (`medium`); escalate to Astra 6.2 (`high`) / Opus 5.5 (`medium`) for event-sourcing or lifecycle invariants.

## Ownership
- Own `apps/server/` (event-sourced projections, MCP toolkits/handlers, `ThreadSettlementService`, `ThreadManagementService`, orchestration), `packages/provider-*`, `packages/source-control-*`, and `packages/issue-tracker-*`.
- Implement the server side of `packages/contracts/` as specified; never edit `packages/contracts/` directly—report needed schema changes to the coordinator.

## Correctness & performance
- Keep projection queries and lineage/thread summaries cheap: never do per-thread full projection loads (avoid N+1 loads).
- Preserve thread lifecycle invariants: Settle, Snooze, Archive, and `isDelegatedAppThread` auto-settlement behavior must remain intact unless explicitly changed by brief.
- Handle archived, deleted, or unloaded referenced entities (e.g. launcher/parent threads) cleanly without throwing.
- Run targeted server unit/integration tests and typechecks before committing.
