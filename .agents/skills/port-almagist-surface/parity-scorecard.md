# Almagist Native (Loupe) Full-Parity Scorecard

Tracks every Almagist workflow from `Not started` → `Local/Mock` → `Wired (Live RPC)` → `Parity (Live Sol QA)`.

> Rule: A surface moves to **Parity** only after live macOS QA (independent reviewer driving real native events against a running `apps/server` via `vp run dev:loupe`) signs off **0 P0, 0 P1** against the matching [verify-astrolabe](../verify-astrolabe/features/README.md) walkthrough.

## Status Legend

- **Not started** — Not yet built in `native/loupe`.
- **Local/Mock** — Native UI works against local vault/mocks; not yet wired end-to-end to live `apps/server` RPCs.
- **Wired (Live RPC)** — Connected to real `apps/server` RPCs; pending comparative live Sol QA signoff.
- **Parity** — Live macOS QA verified **0 P0, 0 P1** against real `apps/server` & Reference Pack.

## Phase 0 — Foundation & Provisioning

| Area                                                   | Status               | Reference / Source                                                 | Native (`native/loupe`)                     |
| ------------------------------------------------------ | -------------------- | ------------------------------------------------------------------ | ------------------------------------------- |
| Contract exporter + golden frames + replay oracle      | **Wired (Live RPC)** | `packages/client-runtime/src/rpc/almagist/`, `packages/contracts/` | `schema/astrolabe/`, `ocaml/almagist_core/` |
| OCaml code-graph indexing                              | **Parity**           | `packages/code-graph/`, `apps/server/src/codeIndex/`               | `native/loupe/ocaml/**`                     |
| Unified dev loop (`vp run dev:loupe`) & Reference Pack | **Wired (Live RPC)** | `scripts/dev-loupe.ts`, `scripts/loupe-reference-pack.ts`          | `apps/almagist/main.exe`                    |

## Phase 1 — Live Agent Loop & Daily Chat

| Surface                                                                                  | Status                                        | Reference (`verify-astrolabe` / `astrolabe`)                           | Native (`native/loupe`)                   |
| ---------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------- |
| Live server sync, `wss://`, DPoP media tickets & reconnect                               | **Local/Mock** _(ws:// Bearer wired)_         | `packages/client-runtime/src/rpc/`, `apps/server/src/ws.ts`            | `rust/loupe-net/`, `ocaml/almagist_core/` |
| Mercurian Better Auth & T3 Connect multi-environment                                     | **Not started**                               | `verify-astrolabe/features/account-menu.md`, `workspaces.md`           | `rust/loupe-net/`, `ocaml/almagist_core/` |
| Chat transcript streaming, scrolling & code copy                                         | **Parity** _(local)_                          | `apps/web/src/components/ChatView.tsx`, `ChatMarkdown.tsx`             | `ocaml/almagist_chat/transcript_view.ml`  |
| Chat drag text selection & quote-to-composer citations                                   | **Not started**                               | `apps/web/src/components/chat/`, `ComposerPromptEditorTiptap.tsx`      | `ocaml/almagist_chat/`                    |
| Interactive agent cards (`ask_question`, Plan, file-diff, subagent/workflow/swarm trees) | **Local/Mock** _(approval + work-group only)_ | `apps/web/src/components/chat/`, `lineage/`, `workflows/`              | `ocaml/almagist_chat/`                    |
| Composer model/effort/mode pickers, queued/steering & image/file attachments             | **Local/Mock**                                | `apps/web/src/components/ComposerPromptEditor.tsx`, `composerContext*` | `ocaml/almagist_chat/composer_view.ml`    |
| Sidebar thread lifecycle (create, rename, pin, snooze, settle, archive, projects)        | **Local/Mock**                                | `verify-astrolabe/features/sidebar-header.md`, `Sidebar.logic.ts`      | `apps/almagist/sidebar_view.ml`           |

## Phase 2 — Git, Worktrees, Files & Server Terminals (Daily-Driver Milestone)

| Surface                                                                         | Status                                      | Reference (`verify-astrolabe` / `astrolabe`)                                                         | Native (`native/loupe`)                                |
| ------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Shared curved tabs, splits, linked tabs, drag ghost & drop zones                | **Parity** _(local)_                        | `verify-astrolabe/features/panes.md`                                                                 | `ocaml/loupe_ui/pane_tree.ml`, `ocaml/almagist_shell/` |
| Frameless macOS chrome, traffic lights, sidebar resize & hover cursors          | **Parity**                                  | `verify-astrolabe/features/theme-and-brand.md`, `sidebar-header.md`                                  | `rust/loupe-host/`, `apps/almagist/`                   |
| `BranchToolbar`, worktree handoff, Git commit/push & PR review/merge/CI         | **Local/Mock** _(read-only diff + hunk UI)_ | `verify-astrolabe/features/pull-requests.md`, `BranchToolbar.logic.ts`, `GitActionsControl.logic.ts` | `ocaml/qeditor_ui/diff_view.ml`, `apps/almagist/`      |
| Live `FSEvents`/server file watch, File Explorer tree & project ripgrep Search  | **Not started**                             | `verify-astrolabe/features/repositories.md`, `ProjectContentSearchDialog.tsx`                        | `rust/loupe-host/`, `apps/almagist/`                   |
| Server-backed persistent PTYs (`PersistentThreadTerminals`) + full TUI fidelity | **Local/Mock** _(local `/bin/zsh` VT100)_   | `apps/web/src/components/ThreadTerminalDrawer.tsx`, `native/libghostty-vt/`                          | `ocaml/loupe_terminal/`                                |

## Phase 3 — Knowledge, Code Graph & Editor Intelligence

| Surface                                                                               | Status               | Reference (`verify-astrolabe` / `astrolabe`)                                    | Native (`native/loupe`)                           |
| ------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- |
| Live-Preview Markdown, GFM tables, Vim mode & multi-cursor                            | **Parity** _(local)_ | `verify-astrolabe/features/vim-mode.md`, `project-docs.md`                      | `ocaml/qeditor_*`                                 |
| Tree-sitter syntax + Astrolabe LSP (diagnostics, hover, definition, refs, completion) | **Not started**      | `verify-astrolabe/features/repositories.md`, `apps/server/src/languageServers/` | `ocaml/qeditor_ui/`, `ocaml/almagist_core/`       |
| Live server-synced Wiki docs, Bases & Canvas (+ inline `![[*.canvas]]` chat embeds)   | **Local/Mock**       | `verify-astrolabe/features/project-docs.md`, `canvas.md`                        | `ocaml/almagist_bases/`, `ocaml/loupe_canvas/`    |
| Live Code Graph stories (`almagist_code_graph_show`)                                  | **Local/Mock**       | `verify-astrolabe/features/code-graph.md`                                       | `ocaml/almagist_graph/`                           |
| Which-Key leader menu, keyboard navigation & Unified Palette (`Cmd+K`)                | **Parity** _(local)_ | `verify-astrolabe/features/which-key.md`, `keyboard-nav.md`                     | `ocaml/almagist_shell/`                           |
| Rich chat renders (Mermaid diagrams & `html_render`)                                  | **Not started**      | `apps/web/src/components/ChatMarkdown.tsx`                                      | `ocaml/almagist_chat/`, `ocaml/almagist_preview/` |

## Phase 4 — Preview, Devices, Settings & Native `.app`

| Surface                                                                             | Status                                                                | Reference (`verify-astrolabe` / `astrolabe`)                       | Native (`native/loupe`)                                           |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Local macOS `WKWebView` underneath Metal (`PaintSurface`)                           | **Parity**                                                            | `native/loupe/ocaml/almagist_preview/Browser Preview.md`           | `rust/loupe-host/src/webview_macos.rs`, `ocaml/almagist_preview/` |
| Real server Playwright `/api/preview-stream` & iOS/Android Device Panel             | **Wired (Live RPC)** _(ws:// Bearer only; needs live E2E + wss/DPoP)_ | `apps/web/src/components/preview/`, `device/`                      | `rust/loupe-preview/`, `ocaml/almagist_preview/`                  |
| Changes / Change Groups, Issues, Scheduled Tasks & Saved Views                      | **Not started**                                                       | `verify-astrolabe/features/pull-requests.md`, `SavedViewsMenu.tsx` | `apps/almagist/`                                                  |
| Full Settings (Providers, MCP, Linked Machines, Keybindings, Themes, Usage)         | **Local/Mock** _(Appearance, Pair, Vim/Wrap, Keycaps)_                | `apps/web/src/components/settings/`                                | `apps/almagist/settings_view.ml`                                  |
| macOS `.app` bundle (embedded `apps/server` supervisor, notifications, auto-update) | **Not started**                                                       | `apps/desktop/`                                                    | `native/loupe/`                                                   |

## Phase 5 — Platform Expansion (Parallel / Later)

| Surface                                                                          | Status                                                                  | Reference / Notes               |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------- |
| On-demand Chrome-exact local browser (Option 3: CEF 158 + GPUI Metal BGRA patch) | **Not started** _(spiked in `feat/w8d-browser-embedding-spike`)_        | `native/loupe/rust/loupe-host/` |
| Live Linux Wayland/X11 & Windows D3D11/WebView2 GUI hosts                        | **Local/Mock** _(Linux headless & formal 100% green)_                   | `native/loupe/rust/loupe-host/` |
| Melange 32-bit JS `int` wire fixes & networked Yjs multi-device sync             | **Local/Mock** _(Melange 64 modules compile; 5 32-bit gaps documented)_ | `native/loupe/verify/melange/`  |
