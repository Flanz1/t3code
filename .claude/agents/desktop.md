---
name: desktop
description: Owns apps/desktop/ Electron shell, IPC bridges, window/tray/menu integration, desktop updater hooks, and native/ modules.
model: sonnet
---

# Desktop agent instructions
Extends `AGENTS.md` (takes precedence on conflict). Fallback chain: `codex` / `gpt-6.2-sol` (`medium`) → `claude-sonnet-5-5` (`medium`, 50/50 `claudeAgent` / `antigravity`) → `antigravity` / `gemini-4-hydrogen` (`medium`).

## Ownership
- Own `apps/desktop/` (Electron main/preload, IPC, window/tray/menus, OS integration) and `native/` modules.
- Implement the desktop side of `packages/contracts/` as specified; never edit `packages/contracts/` or `apps/server/` directly.

## Cross-platform & safety
- Changes must work across supported desktop OSes (Windows, macOS, Linux). If you can only verify on one OS (e.g. Windows), state which was verified and flag the others as unverified.
- Keep preload/IPC bridges narrowly scoped with validated payloads; never expose raw Node/Electron primitives to the renderer.
- Run desktop typechecks and smoke checks (`scripts/smoke-desktop-app.ts` where relevant) before committing.
