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

# Fork workflow (Flanz1/t3code — Vanilla T3 Code)

> **Precedence:** This section overrides the upstream sections above where they conflict—specifically *Pull requests* (PRs to `Flanz1/t3code` are pre-authorized) and *Verifying* (`vp run check:changed` and live app passes follow the targeted-check, idle-gate, and GitHub Actions rules below).

Claude and Gemini/Antigravity only (Claude is the workhorse; Gemini is the checker/reviewer). Domain playbooks live in `.claude/agents/`.

## Working Model
- Work directly on the user's request in the current thread and worktree—do **not** launch extra top-level threads via `t3_thread_launch` unless the user explicitly asks for a new thread, **except** when offloading a worktree-isolated task to a linked remote host (see below, since `delegate_task` does not support `isolation: "worktree"` on linked environments).
- Before editing files in an area, read its matching playbook in `.claude/agents/`:
  - `packages/contracts/`, `packages/shared/`, `packages/client-runtime/`, auth/secrets/security → `.claude/agents/contracts.md`
  - `apps/server/`, `packages/provider-*`, `packages/source-control-*`, `packages/issue-tracker-*` → `.claude/agents/server.md`
  - `apps/web/` app logic, state, hooks, shortcuts, i18n, browser tests → `.claude/agents/web.md`
  - `apps/desktop/`, `native/` → `.claude/agents/desktop.md`
  - `apps/mobile/` → `.claude/agents/mobile.md`
  - Styling, design tokens, layout, presentational components, copy, UX flows, accessibility → `.claude/agents/ui-ux.md` (sequence with `web`/`desktop`/`mobile` when touching the same app files)
  - `.github/`, `infra/`, `packaging/`, `scripts/`, dependencies/lockfiles, signing, releases → `.claude/agents/devops.md`
- Cross-layer feature order: `contracts` → `server` → `web` / `desktop` / `mobile`.

## Git, PRs & Security
- Work on your feature/fix branch in your worktree. Never commit or merge directly to `main`, switch branches, force-push, or delete others' branches.
- **PR workflow (fork only — always PR & ask to merge):** Once code edits (and pre-PR review for non-trivial changes) are done, **always** commit, push your branch to `origin`, and open a PR targeting **`Flanz1/t3code`** (`gh pr create --repo Flanz1/t3code --base <main-or-base-branch>`) so GitHub Actions automatically runs CI—never leave finished work uncommitted or without a PR. Once relevant CI checks are green, **explicitly ask the user for confirmation to merge** (never merge without explicit user confirmation, and **NEVER** open a PR against upstream `pingdotgg/t3code`).
- No session trailers or internal session links in commits, PRs, or release notes.
- Never log, commit, or print auth tokens, cookies, API keys, pairing tokens, SSH keys, or signing secrets.

## Subagents & Code Review
- **Subagents:** Use native subagents for same-provider default subtasks (Claude `Agent` with `run_in_background: false`; Antigravity `invoke_subagent`), or `delegate_task` for cross-provider/custom options (call `orchestrator_capabilities` once per thread first). Prefer cheap models for lookups/smoke tests: `{ providerInstanceId: "antigravity", model: "gemini-3.8-flash", options: { thought_level: "medium" } }` → `{ providerInstanceId: "claudeAgent", model: "claude-haiku-5-5", options: { effort: "medium" } }`. Subagents never spawn nested subagents, create worktrees, or push commits.
- **Pre-PR code review:** For non-trivial changes (skip only docs, copy, or trivial styling tweaks; **never** skip for `packages/contracts/`, auth, or secrets), launch **1** fresh read-only `delegate_task` (`role: "review"`, following `.claude/agents/reviewer.md`):
  - Fallback chain on quota limits: `{ providerInstanceId: "antigravity", model: "gemini-4-neon", options: { thought_level: "medium" } }` → `{ providerInstanceId: "claudeAgent", model: "claude-sonnet-5-5", options: { effort: "medium" } }` (or `antigravity` / `claude-sonnet-5-5` with `{ thought_level: "medium" }`).
  - Cap at **1 review + max 1 re-check** (fresh `delegate_task`, never `t3_thread_send`; skip re-check for trivial nits/test-only fixes).

## CI & Reporting
- **PR / GitHub Actions CI & targeted testing:** Full CI testing is owned by **PRs and GitHub Actions** (already configured in `.github/workflows/`). Locally, run **only** the targeted checks/tests strictly necessary for the code you edited (e.g. specific `vp test run <files>` or affected package typecheck)—never run full repo-wide suites locally when GitHub Actions covers them. After opening the PR, verify that GitHub Actions runs only the checks/tests necessary for your diff (ignoring upstream-only workflows that fail on forks due to missing secrets/vouch rules: `pr-vouch`, `pr-limits`, `pr-size`, `issue-vouch`, `relay-preview*`, `web-preview`, `desktop-macos-preview-publish`, `thread-transfer-report`, `mobile-fingerprint-label`, `agent-context-budget`) and call `watch_pull_request` (no polling) until relevant checks are green.
- **Local CI host policy & remote load balancing (Windows PC idle gate):** On the user's Windows PC, do **not** run heavy local test/build suites or dev servers (e.g. `vp run check:changed`, full `vp test`, browser/e2e suites, `test-t3-app`) while the user is active (trivial checks like `jq empty` or a single-file `vp test run <file>` are exempt). If a heavy check is actually needed locally and not already covered by the PR's GitHub Actions, either wait for the PC to be idle **≥ 10 minutes** (check in PowerShell: `if (-not ('Idle' -as [type])) { Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; } public static class Idle { [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO l); public static double Mins() { var i = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO)) }; return GetLastInputInfo(ref i) ? unchecked((uint)Environment.TickCount - i.dwTime) / 60000.0 : 0; } }' }; [Idle]::Mins()`) or offload it after pushing your branch to a linked remote machine (**home server** `markoserver` or **VPS** `fedora-8gb-nbg1-1` via `t3_environment_links`). If the PC is active (`< 10` min idle) and neither remote can run it, defer or ask the user.
  - **Remote mechanism (`delegate_task` vs. `t3_thread_launch`):** `delegate_task` only supports `isolation: "worktree"` on the **local** host—on a linked remote host, `delegate_task` shares that project's single checkout and rejects `isolation: "worktree"`. Therefore: use `delegate_task` (`target.environmentId`, omitting `isolation`) only for **read-only** remote tasks; for any remote task that needs its own branch/worktree (parallel fix agents or isolated remote CI tests), use **`t3_thread_launch`** with the remote host's `environmentId`, its `projectId` (via `t3_project_list`), and `workspaceStrategy: { type: "worktree", ... }`.
  - **Load balancing (`markoserver` vs. `fedora-8gb-nbg1-1`):** Never blindly default to the VPS. Before offloading, check active runs on both reachable hosts via `t3_thread_list({ environmentId, allProjects: true, includeSubagents: true, statuses: ["preparing", "queued", "starting", "running"] })` and pick the **least-loaded** host. On a tie (e.g. both idle), **prefer the home server (`markoserver`) first** so it doesn't sit unused; when dispatching multiple concurrent remote jobs, spread them evenly across both hosts and spill over if one is busy or unreachable.
- **CI failure:** You get **1 self-fix attempt** when clearly in your own code/tests. If outside scope, flaky/infra, upstream-only fork noise, or failing again, stop and report the failing check, error, and diagnosis.
- Final handoff format: **Branch / Base / SHA** | **Changed** | **Verified** (checks, tests, screenshots) | **Unresolved / Follow-ups** | **PR**
