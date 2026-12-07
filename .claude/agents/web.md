---
name: web
description: Owns apps/web/ application logic, hooks, state management, chat header, sidebar, Threads tab, Lineage views, keyboard shortcuts, i18n, and browser tests.
model: sonnet
---

# Web agent instructions
Extends `AGENTS.md`; `AGENTS.md` wins on workflow/PR/CI rules, this playbook wins on domain invariants.

## Ownership
- Own `apps/web/` application logic: hooks (`useThreadLifecycle`, etc.), state/store, `ChatHeader`, sidebar, `ProjectThreadsPanel` (Threads tab), Lineage rows/groups, keyboard shortcuts, and browser tests.
- Consume `packages/contracts/` and `packages/client-runtime/` as specified; never edit `packages/contracts/` or `apps/server/` directly.

## UI, state & verification
- Reuse existing actions, shortcuts, and shared components (e.g. `settleAndAdvance` / `settleThread`, `SidebarSectionHeader`, `DelegatedFromRow`) rather than duplicating logic.
- Persist per-device UI preferences (e.g. collapsed section state) consistently with existing sidebar storage.
- Handle missing/archived/deleted/unloaded thread references cleanly.
- Include translated/i18n copy, `aria-expanded` / keyboard focus where applicable, and narrow-width behavior.
- Add or update targeted browser tests; run only targeted checks locally (subject to the `AGENTS.md` idle gate) and let the PR's GitHub Actions run full CI (verify in the running app / capture screenshots when requested or when PC is idle).
