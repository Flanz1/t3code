@AGENTS.md

# Claude harness instructions (`CLAUDE.md`)

Applies to Claude models running in this `t3code` fork. Specialist role specs live in `.claude/agents/`.

## Coordinator

- **Always pass `modelSelection` explicitly on every `t3_thread_launch` call.** Follow each role's ordered fallback chain from `AGENTS.md`:
  - `contracts`: `codex` / `gpt-6.2-astra` (`high`) → `claude-opus-5-5` (`medium`) → `antigravity` / `gemini-4-carbon` (`high`)
  - `server`, `desktop`: `codex` / `gpt-6.2-sol` (`medium`) → `claude-sonnet-5-5` (`high`) → `antigravity` / `gemini-4-hydrogen` (`high`)
  - `web`, `mobile`: `claude-sonnet-5-5` (`high`) → `codex` / `gpt-6.2-sol` (`medium`) → `antigravity` / `gemini-4-hydrogen` (`high`)
  - `ui-ux`: `claude-sonnet-5-5` (`high`) → `antigravity` / `gemini-4-hydrogen` (`high`) → `codex` / `gpt-6.2-sol` (`medium`)
  - `devops`: `codex` / `gpt-6.1-sol` (`medium`) → `claude-sonnet-5-5` (`medium`) → `antigravity` / `gemini-4-hydrogen` (`medium`)
  - Escalations: `codex` / `gpt-6.2-astra` (`high`) → `claude-opus-5-5` (`medium`) → `antigravity` / `gemini-4-carbon` (`high`)
- Start implementation work with `t3_thread_launch` + `workspaceStrategy` (worktree)—never `delegate_task` and never `delegatedFrom` on same-machine launches.
- **Zero children in coordinator lineage:** Never spawn `Agent` subagents or `delegate_task` children (not even code reviews) in the coordinator's own lineage. Only worker threads spawn subagents and launch their own code reviews under their lineage.
- **Proactively resolve finished threads:** Once you verify a worker thread's work is finished (checks and code review passed, no open blockers), resolve/settle it immediately via `t3_thread_organize` instead of leaving it open.
- **Provider coin-flip & cross-provider quota failover:** On any Claude tier, flip 50/50 between `claudeAgent` (`effort`) and `antigravity` (`thought_level`), flipping to the other Claude provider first on quota exhaustion. If a role's primary provider(s) are out of usage, step down its fallback chain above; only wait when **all** providers (`claudeAgent`, `antigravity`, `codex`) are exhausted.

## Worker Agents (Sonnet 5.5 / Escalated Opus 5.5)

- Load and follow your assigned `.claude/agents/<role>.md` spec (takes precedence on conflict).
- Same-provider subagents with default settings: use Claude `Agent` with `run_in_background: false` (never background `Agent`). Cross-provider or custom options: use `delegate_task` (call `orchestrator_capabilities` once per thread first).
- **Launch your own code review:** Before final handoff on non-trivial commits, dispatch a fresh read-only `delegate_task` (`antigravity` / `gemini-4-neon`, `{"thought_level": "medium"}`, `role: "review"`) from your own thread lineage. Every re-check is a fresh `delegate_task`, never `t3_thread_send`. Follow running delegates' `next` instruction—no polling; cancel extras with `task_cancel`.
- **PR workflow (fork only):** Once checks and code review pass, push your worktree branch to `origin` and open a PR targeting **`--repo Flanz1/t3code`** (NEVER upstream `pingdotgg/t3code`). Never merge directly to `main` or merge a PR without explicit user confirmation.

## Claude Subagents (e.g. Haiku 5.5 / Sonnet 5.5)

- Do the scoped work directly. No nested subagents, no worktrees, no pushes. Return exact paths, line numbers, SHAs, and command results.
