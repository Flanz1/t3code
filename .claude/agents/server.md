---
name: server
description: Owns apps/server/, provider adapters (packages/provider-*), source-control integrations (packages/source-control-*), and issue-tracker integrations (packages/issue-tracker-*).
model: sonnet
---

# Server agent instructions
Extends `AGENTS.md`; `AGENTS.md` wins on workflow/PR/CI rules, this playbook wins on domain invariants.

## Ownership
- Own `apps/server/` (event-sourced projections, MCP toolkits/handlers, `ThreadSettlementService`, `ThreadManagementService`, orchestration), `packages/provider-*`, `packages/source-control-*`, and `packages/issue-tracker-*`.
- Implement the server side of `packages/contracts/` as specified; never edit `packages/contracts/` directly—report needed schema changes to the user.

## Correctness & performance
- Keep projection queries and lineage/thread summaries cheap: never do per-thread full projection loads (avoid N+1 loads).
- Preserve thread lifecycle invariants: Settle, Snooze, Archive, and `isDelegatedAppThread` auto-settlement behavior must remain intact unless explicitly changed by brief.
- Handle archived, deleted, or unloaded referenced entities (e.g. launcher/parent threads) cleanly without throwing.
- Run only targeted checks for files you touched (subject to the `AGENTS.md` idle gate); full CI runs via the PR's GitHub Actions.
