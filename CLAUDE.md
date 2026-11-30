@AGENTS.md

# Claude harness instructions (`CLAUDE.md`)

Applies to Claude models running in this `t3code` fork. Specialist role specs live in `.claude/agents/`.

## Coordinator (Claude Opus 5.5, `effort: "high"` / `thought_level: "high"`)
- Start implementation work with `t3_thread_launch` + `workspaceStrategy` (worktree)—never `delegate_task` and never `delegatedFrom` on same-machine launches.
- Default workers: `claude-sonnet-5-5` or `codex` / `gpt-6.1-sol`. Escalated workers: `claude-opus-5-5` or `codex` / `gpt-6.2-astra`.
- **Claude provider coin-flip & quota failover:** For any Claude dispatch (`claude-sonnet-5-5` / `claude-opus-5-5`), flip a 50/50 coin between `claudeAgent` (`{"effort": "high"}`) and `antigravity` (`{"thought_level": "high"}`). If one returns no usage left, flip to the other; if both are exhausted, wait for the usage limit to come back.
- Call `orchestrator_capabilities` once per thread before your first `delegate_task`.
- Dispatch all code reviews to `antigravity` / `gemini-4-neon` (`{"thought_level": "medium"}`, `role: "review"`). Every re-check is a fresh `delegate_task`, never `t3_thread_send`.
- Follow running delegates' `next` instruction—no polling. Cancel extras with `task_cancel`.

## Worker Agents (Sonnet 5.5 / Escalated Opus 5.5)
- Load and follow your assigned `.claude/agents/<role>.md` spec (takes precedence on conflict).
- Same-provider subagents with default settings: use Claude `Agent` with `run_in_background: false` (never background `Agent`). Cross-provider or custom options: use `delegate_task`.
- Commit locally on your worktree branch; do not push or open a PR unless explicitly instructed.

## Claude Subagents (e.g. Haiku 5.5 / Sonnet 5.5)
- Do the scoped work directly. No nested subagents, no worktrees, no pushes. Return exact paths, line numbers, SHAs, and command results.
