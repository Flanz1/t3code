# T3 Code

T3 Code is a minimal GUI for coding agents. A Node WebSocket server wraps provider CLIs and agents (Codex, Claude Code, Cursor, Grok, OpenCode, Antigravity, Kiro, Pi, Muse Code, fx) and serves web, desktop, and mobile clients.

You can think of T3 Code as an open source "bring-your-own-subscription" alternative to apps like Claude Desktop, Codex App, Cursor Glass and Conductor.

## What makes T3 Code special?

We have over 500,000 users who love T3 Code. It's important we maintain the things they love as we continue to iterate on the product. Here's a brief list of the things we can never compromise on.

### 1. Open at the core

T3 Code is truly open. We share our roadmap, we share how we think about things, and of course we share all our code. A large number of our users run forks (our MIT license covers source code only, not T3 Code's trademarks or branding; see [TRADEMARK.md](TRADEMARK.md)). We work in the open, and should strive to stay that way.

### 2. Performance without compromise

Lots of apps have gotten bogged down with bad tech decisions and "slop". We have not, and we're proud of the performance of T3 Code. We regularly audit for performance regressions, often caused by sending too much data over websockets, css animations causing gpu spikes, lists being hard to render, and more. Make sure all changes are considerate of performance impact.

### 3. Remote ready

The architecture of T3 Code's websocket layer (`t3`) enables a lot of awesome remote features. These have become core to the product. Whether users are connecting directly over their local network, using Tailscale, or leaning in fully with T3 Connect (our tunnel solution, also in this repo), we need to make sure new features are properly supported.

### 4. Multi-surface

T3 Code has 3 key app surfaces: **web**, **desktop**, and **mobile**.

**Web** is kind of two surfaces, as we have the public facing "app.t3.codes" as well as locally hosting the web app through the `t3` command. Both need to be supported by all new features where reasonable.

**Desktop** is the main surface most users install first. It's a full Electron app that bundles the server runner as well. The desktop app can also be used as the host server, allowing remote connections from app.t3.codes or the mobile app.

**Mobile** is a React Native app for both iOS and Android, available on the App Store and Google Play. The mobile app allows for connecting to any T3 Code server to control work remotely.

## A note from Theo

I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

Of note: Most T3 Code contributions will come from T3 Code itself, often controlled remotely. This means you should be careful about accessing data, killing dev servers, and other things that may damage the T3 Code instance that the contributor is using.

## Terminology

- **you** = the agent reading this file. **we / us / maintainers** = Theo, Julius, and the people building T3 Code. **user** = person driving coding agents in T3 Code. **agent** = coding agent running inside T3 Code.
- Domain terms (environment, project, thread, turn, provider, checkpoint, etc.): [00_glossary.md](docs/internals/00_glossary.md).

## The three ways to hurt yourself

1. **Killing by pattern.** Never `pkill -f`, `pgrep | kill`, or `kill` a PID you found by matching a name, path, or worktree string. Your own agent process has this worktree's path in its argv, and this machine runs several other dev servers at once. Kill only a PID you captured at spawn, or the owner of your port from `ss -H -ltnp` after confirming `/proc/<pid>/cwd` is your worktree.
2. **Writing to the live install.** `~/.t3/userdata` is the developer's real T3 Code database, in use while you work. Reading or copying from it is fine. Never start a server against it, never open it read-write, never clean it up.
3. **Baking in origins.** Never set `VITE_HTTP_URL` or `VITE_WS_URL` for dev. Dev is single-origin and Vite proxies `/api`, `/ws`, `/oauth`, and `/.well-known`. Setting them bakes localhost into the bundle and silently breaks every remote browser.

## Hit every surface

The most common defect in this repo is a change that works on the path you tested and is missing everywhere else. Before calling frontend work done, walk this list and say which entries applied:

- **Entry points.** Chat view, Settings, command palette, and keybindings. Fixing one is not fixing the feature.
- **Clients.** Web, desktop (Electron shell/IPC), and mobile (React Native). Shared logic lives in `packages/client-runtime`.
- **Providers.** Every provider adapter needs a decision, even if the decision is "not supported here".
- **Agents.** Capabilities a user triggers should be service methods reachable by MCP tools and scheduled tasks, not inline handler code.
- **Contracts.** Wire changes go in `packages/contracts` so server, web, mobile, and desktop follow.
- **Reverse states.** Every way in needs a way out and a way to see it (snooze/unsnooze, close/reopen). A one-way door is a bug.
- **Connection modes.** Local, remote/relay, and tunnel; multi-device and multi-environment.
- **Languages.** Translate user-facing copy in `apps/{web,mobile}/src/i18n/translations` (`vp run i18n:generate` / `vp run i18n:check`) and `apps/marketing/src/i18n`. See [14_i18n.md](docs/internals/14_i18n.md).
- **Docs.** Check whether the change makes existing guidance inaccurate. Follow [Documentation](#documentation).

## Dev servers and test data

See [00_development.md](docs/operations/00_development.md) for setup, ports, seeding (`vp run migrate-dev-db`), and [reusable dev auth](docs/operations/00_development.md#reusable-dev-credential). Agent-specific rules:

- **Worktree setup:** Wait while `.t3/setup-running` names a live PID; do not run `vp i` concurrently. If no `.t3/setup-*` marker exists, run `vp i` yourself.
- **Process lifecycle:** Start dev servers, Metro, and builds from your own shell so they exit with your session—never detach with `systemd-run`, `nohup`, `setsid`, or `tmux` unless asked. Stop background tasks with your harness's own stop (`vp` does not forward SIGTERM to child Vite/server processes).
- **Sharing (`vp run dev --share`):** Wait for `pairingUrl:` and hand the full URL to the user. Never wire `tailscale serve` by hand, open the URL yourself, or consume the user's one-time pairing link. Mint another with `node apps/server/src/bin.ts pair` if needed.
- **Test data:** Always copy in (never symlink) and refresh `statev2.sqlite`, not `state.sqlite`. Bring `secrets` / `settings.json` only if the flow under test needs them.
- **Extra checkouts:** Put `git worktree add` next to this worktree, not in `/tmp`, and remove it when done.

## Verifying

- Before you push, run `vp run check:changed`. **Do not run repo-wide checks** (`vp check`, `vp run -r test`, `vp run -r typecheck`) unless asked—CI owns the full suite.
- Iterate with `vp test run <files>` (add `-t "<name>"` for large files) and `vp run typecheck` (`effect-tsgo tsrs --noEmit`). Run `node -e` snippets from the owning package (`effect` does not resolve from repo root).
- Follow [15_testing.md](docs/internals/15_testing.md) for what to test, bug-fix proof, draining async work (no sleeps/polling), web browser tests (`await using screen = await render(...)`), and real-app [Scenarios](docs/internals/15_testing.md#scenarios) (`vp run scenarios:prove`).
- Give user-visible frontend changes one integrated pass in a real client: `test-t3-app` for web, `test-t3-mobile` for mobile (primary agent only; subagents do not launch dev servers). Inspect the rendered result and walk the flow as a user using the feature—checking layout, visual hierarchy, and ergonomics—and fix anything rough until you are satisfied before handing back. Use the free `Replay (dev)` provider unless the change depends on a real provider (then pick its cheapest model, e.g. Haiku or Luna). On mobile, run `vp run mobile:install <ios|android> [device-id]` before Metro rather than rebuilding from scratch.

## Evals

`evals/` checks how real models behave with T3 Code's model-facing text: agent instructions, MCP tool descriptions and schemas, and generated titles. Before changing that text, read [evals/README.md](evals/README.md) and run the evals it names. When fixing a model behavior bug, add a case that fails before the fix.

## Pull requests

- Never make a PR unless the developer explicitly asks you to do so.
- `origin` is not always GitHub. Check `git remote get-url origin` before your first forge command and use that forge's CLI and skill. See [Forge mirror](docs/operations/00_development.md#forge-mirror-optional).
- Conventional commit titles, plain language: `fix(web): new threads no longer spike CPU`.
- Body: the problem in a sentence or two, then how you fixed it. End with the model and harness that did the work.
- UI changes need before/after images; motion or timing needs a short video. Upload PR evidence to GitHub—never commit PR-only screenshots or assets.
- One request is one PR. Split only when asked. Outside contributions follow [CONTRIBUTING.md](CONTRIBUTING.md#one-problem).
- When babysitting: call `watch_pull_request` and end your turn. Do not poll or sleep. Verify each bot finding against the source, fix real ones, dismiss false positives with a written reason. Stay quiet when nothing is new; stop when bots are green on the latest commit.

## Documentation

Most code changes do not need an internal documentation change. Agents can read the code.

- `docs/internals/` is for architectural decisions and their reasons, constraints that span components, and implementation traps that are hard to discover from the source. Before adding a paragraph, ask what a maintainer would get wrong without it. If reading the relevant code answers the question, leave it out.
- Do not document every feature, enumerate fields, methods, constants, timeouts, or migration numbers, narrate control flow, maintain file catalogs, or append PR summaries. Anything that can drift will drift; types, tests, and code already record the implementation. The glossary defines shared vocabulary; it is not a feature index.
- A local reason the code can't show goes in a short nearby code comment. Use an internal doc when the reasoning crosses boundaries or needs context the code cannot carry well. Link to the relevant source instead of copying it.
- When a documented decision or constraint changes, rewrite or remove the affected text. Do not append another account of the new behavior. A new internal page needs a distinct, durable reason to exist.
- `docs/user/` helps users accomplish tasks in the shipped product's voice, without implementation details or contributor tooling. Focus on what a feature does, how to start, and anything unintuitive—not descriptions of buttons, layouts, or UI tweaks.
- `docs/operations/` holds maintainer setup, release, and debugging runbooks. Keep end-user server instructions in `docs/user/`.

## Plans and work artifacts

- Do not commit implementation plans, research notes, or agent scratch files (keep temporary material outside the worktree).
- Track active maintainer work in its GitHub issue or project item; external proposals belong in Ideas discussions. A merged PR is the implementation record.

## Where code lives

- `apps/server` - WebSocket, event-sourced orchestration (`Orchestrator` → `EventSink` → `EffectWorker`), providers, checkpointing. Read [02_effect-services.md](docs/internals/02_effect-services.md) and `.repos/effect/LLMS.md`.
- `apps/web` - React/Vite UI. `apps/desktop` wraps it; `apps/mobile` is React Native; `apps/marketing` is the site.
- `packages/contracts` - Effect/Schema wire contracts plus small derived helpers. No heavy runtime logic.
- `packages/shared` - shared runtime utils, subpath exports, no barrel.
- `packages/client-runtime` - client connection and domain state shared by web and mobile.
- `.repos/` - vendored read-only references. Never edit or import from them (`vpr sync:repos` updates them; if sparse-checked-out, read via `git show origin/main:.repos/<path>`).

### Internal docs by area

Read the matching doc before changing code in that area; code review enforces them.

| Area                                       | Read first                                                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture & orchestration               | [00_glossary.md](docs/internals/00_glossary.md), [01_architecture.md](docs/internals/01_architecture.md)                                                                                          |
| Server Effect services & errors            | [02_effect-services.md](docs/internals/02_effect-services.md)                                                                                                                                     |
| Providers & ACP                            | [03_providers.md](docs/internals/03_providers.md)                                                                                                                                                 |
| Auth, MCP, guest links, assets, security   | [04_environment-auth.md](docs/internals/04_environment-auth.md), [SECURITY.md](SECURITY.md)                                                                                                       |
| Remote routes, peer links, previews        | [05_remote.md](docs/internals/05_remote.md)                                                                                                                                                       |
| T3 Connect & relay                         | [06_t3-connect.md](docs/internals/06_t3-connect.md)                                                                                                                                               |
| Server updates & crash recovery            | [07_server-updates.md](docs/internals/07_server-updates.md)                                                                                                                                       |
| Telemetry & analytics                      | [08_product-analytics.md](docs/internals/08_product-analytics.md)                                                                                                                                 |
| Client connection & sync runtime           | [09_connection-runtime.md](docs/internals/09_connection-runtime.md)                                                                                                                               |
| Web UI primitives, styles & React Compiler | [10_web-ui.md](docs/internals/10_web-ui.md)                                                                                                                                                       |
| Mobile layout, navigation & dev lifecycle  | [11_mobile-layout.md](docs/internals/11_mobile-layout.md), [12_mobile-navigation.md](docs/internals/12_mobile-navigation.md), [13_mobile-development.md](docs/internals/13_mobile-development.md) |
| Translations & UI copy                     | [14_i18n.md](docs/internals/14_i18n.md)                                                                                                                                                           |
| Writing & reviewing tests                  | [15_testing.md](docs/internals/15_testing.md)                                                                                                                                                     |
| Wire budgets, server metrics & perf        | [16_performance-regressions.md](docs/internals/16_performance-regressions.md)                                                                                                                     |
| Repo & package scripts                     | [17_scripts.md](docs/internals/17_scripts.md)                                                                                                                                                     |

## Taste

- Complexity belongs at the adapter boundary. Orchestration stays pure, UI stays dumb.
- Client mutations use `createEnvironmentRpcCommand`, declare protected methods in `CLIENT_GUARDED_RPC_SCOPES`, and gate UI with `permissionAtom` (server stays authoritative). Keep raw RPC clients inside `rpc/`.
- Server features are Effect services using `Effect.fn("Service.operation")` with thin transport handlers; see [02_effect-services.md](docs/internals/02_effect-services.md).
- `apps/web/src/components/ui` exports own their look (`shadcn/no-restyle` enforces this); see [10_web-ui.md](docs/internals/10_web-ui.md).
- Inferred types over annotations. `any` is the enemy.
- Default to no comment. Write one only for a constraint, external quirk, or invariant the code can't show (1–4 lines max; `t3code/no-low-value-comments` enforces this).
- React effects are only for synchronizing with external systems. Derive in render and act in handlers; any remaining effect states its reason via `// oxlint-disable-next-line t3code/no-unreasoned-state-sync -- <why>`.
- No continuously repainting animations; they peg the GPU on high-refresh displays.
- Security matters, but do not over-index on dev-mode or maintainer-only features. Read [SECURITY.md](SECURITY.md) before auditing or triaging reports.
- If a rule here fights the task in front of you, say so loudly and get a human sign-off before breaking it.

---

# Coordinator instructions (Flanz1/t3code fork)

Canonical orchestration and shared agent rules for this `t3code` fork (Claude, Codex, and Gemini/Antigravity). Specialist role specs live in `.claude/agents/`.

## Delegation & Topology

- Launch each substantial task as a **new top-level thread** via `t3_thread_launch` in an isolated git worktree (`feat/<task>` or `fix/<task>`). Never bury real feature work in a `delegate_task` child.
- **Zero children in coordinator lineage:** The coordinator must **not** spawn subagents (`Agent` / `spawn_agent`) or `delegate_task` children in its own lineage—not even for code reviews. Only top-level worker threads have the power to spawn subagents and launch code reviews under their own lineage.
- **Never** pass `delegatedFrom` on same-machine `t3_thread_launch` calls (it sets `isDelegatedAppThread`, triggering premature auto-settlement and breaking sidebar/prompt behavior).
- Give each worker a complete brief: objective, relevant file paths, architectural constraints, verification requirements (tests, browser checks, screenshots), and base branch. Never pass the user's prompt through raw.
- Set branch base explicitly: `origin/main` (`startFromOrigin: true`) for independent work; the required local/remote feature branch (e.g. `origin/feat/coordinator-layout`) for stacked work. Never create worktrees in the shell.
- Assign ownership by directory so threads don't overlap; sequence shared changes.
- Route to specialist roles (`.claude/agents/`):
  - `packages/contracts/`, `packages/shared/`, `packages/client-runtime/`, auth/secrets/security (`packages/secret-provider-*`, `packages/ssh/`, `packages/tailscale/`) → `contracts`
  - `apps/server/`, `packages/provider-*`, `packages/source-control-*`, `packages/issue-tracker-*` → `server`
  - `apps/web/` app logic, state, hooks, shortcuts, i18n, browser tests → `web`
  - `apps/desktop/` Electron shell, IPC, tray/window, `native/` → `desktop`
  - `apps/mobile/` mobile app logic, screens, mobile audits/e2e → `mobile`
  - Styling, design tokens, layout, presentational components, copy, UX flows, accessibility (any app) → `ui-ux`
  - `.github/`, `infra/`, `packaging/`, `scripts/`, dependencies/lockfiles, signing, releases → `devops`
  - Read-only commit/diff review → `reviewer` (launched by the owning worker thread via `delegate_task`, never by the coordinator)
- Cross-layer feature order: `contracts` → `server` → `web` / `desktop` / `mobile`. Do not start a dependent layer until the prior contract/branch is ready.

## Model & Effort Roster

Never silently invent an unlisted model—only step down the explicit **Quota Fallback Chain** below when a provider returns a usage/quota limit error.

- **Always pass `modelSelection` explicitly on every `t3_thread_launch` call.** Never omit it—omitting `modelSelection` is rejected for in-thread launches so the coordinator always selects the intended role tier below.

| Role                                       | 1st Choice (Primary)                                         | 2nd Choice (Quota Fallback)                                    | 3rd Choice (Final Fallback)                                  |
| ------------------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------ |
| **Contracts & Security (`contracts`)**     | `codex` / `gpt-6.2-astra` (`high`)                           | (`claudeAgent` / `antigravity`) `claude-opus-5-5` (`medium`)   | `antigravity` / `gemini-4-carbon` (`high`)                   |
| **Server & Desktop (`server`, `desktop`)** | `codex` / `gpt-6.2-sol` (`medium`)                           | (`claudeAgent` / `antigravity`) `claude-sonnet-5-5` (`high`)   | `antigravity` / `gemini-4-hydrogen` (`high`)                 |
| **Web & Mobile (`web`, `mobile`)**         | (`claudeAgent` / `antigravity`) `claude-sonnet-5-5` (`high`) | `codex` / `gpt-6.2-sol` (`medium`)                             | `antigravity` / `gemini-4-hydrogen` (`high`)                 |
| **UI/UX (`ui-ux`)**                        | (`claudeAgent` / `antigravity`) `claude-sonnet-5-5` (`high`) | `antigravity` / `gemini-4-hydrogen` (`high`)                   | `codex` / `gpt-6.2-sol` (`medium`)                           |
| **DevOps (`devops`)**                      | `codex` / `gpt-6.1-sol` (`medium`)                           | (`claudeAgent` / `antigravity`) `claude-sonnet-5-5` (`medium`) | `antigravity` / `gemini-4-hydrogen` (`medium`)               |
| **Worker (Escalated)**                     | `codex` / `gpt-6.2-astra` (`high`)                           | (`claudeAgent` / `antigravity`) `claude-opus-5-5` (`medium`)   | `antigravity` / `gemini-4-carbon` (`high`)                   |
| **Code Review (`reviewer`)**               | `antigravity` / `gemini-4-neon` (`medium`)                   | `codex` / `gpt-6.2-astra` (`medium`)                           | (`claudeAgent` / `antigravity`) `claude-sonnet-5-5` (`high`) |
| **Subagents**                              | `antigravity` / `gemini-3.8-flash` (`medium`)                | `claudeAgent` / `claude-haiku-5-5` (`medium`)                  | `codex` / `gpt-6.1-sol` (`low`)                              |

_(Option key by provider: `claudeAgent` → `effort`, `antigravity` → `thought_level`, `codex` → `reasoningEffort`.)_

### Provider Coin-Flip & Cross-Provider Quota Failover

- **Claude 50/50 coin-flip:** Whenever dispatching a Claude tier (`claude-sonnet-5-5` or `claude-opus-5-5`), flip a 50/50 coin between `claudeAgent` (`{"effort": "..."}`) and `antigravity` (`{"thought_level": "..."}`). If one returns no usage left, immediately flip to the other Claude provider first.
- **Cross-provider ladder:** If a role's 1st choice provider(s) are out of usage, move to its **2nd Choice** on another provider, and if that is also out of usage, move to its **3rd Choice**.
- **All providers exhausted:** Only pause and wait for usage limits to reset (and report the wait to the user) once **all** providers in the role's chain (`claudeAgent`, `antigravity`, and `codex`) are out of usage.

## Escalations (Review, Blockers & CI)

- **Escalate a thread to Opus 5.5 or Astra 6.2** when:
  - Changes span shared contracts, event-sourced projections, server handlers, and multiple clients.
  - High-risk invariants apply (settlement/lifecycle state machines, concurrency, auth/secrets, migrations).
  - A Sonnet 5.5, Sol 6.2, or Sol 6.1 worker fails twice on the same root cause, stalls, or hits repeated `REQUEST CHANGES` review loops.
- **Code review (`REQUEST CHANGES`):**
  - Trivial/tiny findings → owning worker fixes directly (no extra delegate).
  - Substantive in-scope defect → owning worker thread fixes (or coordinator escalates the thread's model) and the **worker thread** re-reviews via a **new** `delegate_task` under its own lineage (pass brief, prior findings, and any objections; never reuse an old review thread with `t3_thread_send`).
  - Out-of-scope edit (e.g. `packages/contracts/` modified by `web`/`mobile`) → revert and route to owner.
  - Security/auth/settlement-invariant finding → route to `contracts` / `server` (get user approval if breaking).
- **CI failure (after 1 worker self-fix or out-of-scope):**
  - Wrong code → owning role (or escalate model if it fails twice)
  - Contract/schema mismatch → `contracts`
  - Visual/UI failure → `ui-ux`
  - Build, env, flaky test, or workflow config → `devops`

## Reporting & Thread Lifecycle

- Read threads with `t3_thread_read` before reporting status; always cite threads by their `link` verbatim.
- Surface branch stacking (independent `origin/main` vs. stacked feature branch) and note if the user's running app is built from a different branch.
- **Proactively resolve finished threads:** When you deem a worker thread's work finished (verified, reviewed, and no open blockers), proactively resolve/settle it via `t3_thread_organize` without waiting to be asked (**Settle / Resolve** = done for now, searchable, reopens on new message; **Snooze** = defer; **Archive** = hidden, refuses messages).
- Cancel unneeded delegates with `task_cancel` (never `t3_thread_interrupt` on a `childThreadId`). Never poll running delegates.
- Concise only: decisions, results, blockers, material risks.

---

# Shared agent instructions (all agents)

## Working, Git & Security

- Stay within assigned directory scope, role spec (`.claude/agents/<role>.md`), and worktree branch. Never commit or merge directly to `main`, switch branches, force-push, or delete others' branches.
- **PR workflow (fork only):** Once local checks and code review pass, **push your worktree branch to `origin` and open a PR automatically** targeting **`Flanz1/t3code`** (`gh pr create --repo Flanz1/t3code --base <main-or-base-branch>`). **NEVER** open a PR against upstream (`pingdotgg/t3code`), and do **not** merge the PR until the user explicitly confirms.
- Continue until done or blocked. Request escalation to Astra 6.2 or Opus 5.5 if your model isn't enough; never lower quality or ship fragile workarounds.
- No session trailers or internal session links in commits, PRs, or release notes.
- Never log, commit, or print auth tokens, cookies, API keys, pairing tokens, SSH keys, or signing secrets.
- On conflict with another thread's work: don't overwrite—report affected files, cause, and proposed resolution to the coordinator.

## Subagents

- Worker threads may spawn subagents for parallel research, targeted checks, or isolated subtasks; they appear under the worker's Lineage.
- Same provider, default settings → native subagent tool (Claude `Agent` with `run_in_background: false`; Codex `spawn_agent`). Cross-provider or custom options → `delegate_task`.
- Subagents do the work directly—never spawn nested subagents unless explicitly instructed, and never create worktrees or push commits.

## Verification & Code Review

- Run relevant typechecks, linters, and unit/integration tests before committing.
- UI changes: verify in the running app, capture screenshots when requested, include translated/i18n copy and accessibility attributes (`aria-expanded`, focus), and report clearly if mobile/desktop is N/A.
- **Worker-launched code review:** Before handing back non-trivial commits (skip only for trivial docs/copy/config tweaks), the **worker thread itself** calls `orchestrator_capabilities` (once per thread) and launches a fresh read-only **Gemini 4 Neon (Medium)** `delegate_task` (`providerInstanceId: "antigravity"`, `model: "gemini-4-neon"`, `options: {"thought_level": "medium"}`, `role: "review"`) under its own lineage. Fix substantive findings and re-review via a **new** `delegate_task` (never `t3_thread_send`), then include the review verdict in the final handoff.

## CI & Self-Fix

- **CI/test failure:** You get **1 self-fix attempt** when clearly in your own code/tests. If outside your scope, flaky/infra, or failing again, stop and report the failing check, error, and diagnosis to the coordinator.

## Reporting

- Report **only** when finished, blocked, or needing approval.
- Final handoff format: **Branch / Base / SHA** | **Changed** | **Verified** (checks, tests, screenshots) | **Unresolved / Follow-ups** | **PR**
