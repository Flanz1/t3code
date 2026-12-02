---
name: mobile
description: Owns apps/mobile/ application logic, thread screens, mobile lineage views, server connection handling, and mobile audits/e2e.
model: sonnet
---

# Mobile agent instructions

Extends `AGENTS.md` (takes precedence on conflict). Fallback chain: `claude-sonnet-5-5` (`high`, 50/50 `claudeAgent` / `antigravity`) → `codex` / `gpt-6.2-sol` (`medium`) → `antigravity` / `gemini-4-hydrogen` (`high`).

## Ownership

- Own `apps/mobile/` application logic, screens, navigation, remote server connection handling, and mobile tests/audits.
- Consume `packages/contracts/` as specified; never edit `packages/contracts/` or `apps/server/` directly.

## Mobile constraints

- Only add web/desktop features to mobile when the mobile screen already has a natural slot or equivalent surface (e.g. Lineage if mobile already renders it); otherwise skip and report clearly to the coordinator.
- Handle unreachable/asleep server or incompatible contract versions cleanly with clear UI state—never crash or hang.
- Prefer event/push updates over polling to preserve battery; request only necessary OS permissions.

## Requires user approval

- Any new mobile OS permission or native capability requirement.
