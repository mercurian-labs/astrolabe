# Almagist Native (Loupe) Full-Parity Scorecard

Tracks every Almagist workflow from `Not started` → `Local/Mock` → `Wired (Live RPC)` → `Parity (Live Sol QA)`.

> Rule: A surface moves to **Parity** only after live macOS QA (independent reviewer driving real native events against a running `apps/server` via `vp run dev:loupe`) signs off **0 P0, 0 P1** against the matching [verify-astrolabe](../verify-astrolabe/features/README.md) walkthrough.

## Status Legend

- **Not started** — Not yet built in `native/loupe`.
- **Local/Mock** — Native UI works against local vault/mocks; not yet wired end-to-end to live `apps/server` RPCs.
- **Wired (Live RPC)** — Connected to real `apps/server` RPCs and integrated in `apps/almagist`; pending comparative live Sol QA signoff.
- **Parity** — Live macOS QA verified **0 P0, 0 P1** against real `apps/server` & Reference Pack.

## Phase 0 — Foundation & Provisioning

| Area                                                                                   | Status     | Reference / Source                                                 | Native (`native/loupe`)                     |
| -------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------ | ------------------------------------------- |
| Contract exporter + golden frames + replay oracle (224 RPCs, 154 frames, 19 scenarios) | **Parity** | `packages/client-runtime/src/rpc/almagist/`, `packages/contracts/` | `schema/astrolabe/`, `ocaml/almagist_core/` |
| OCaml code-graph indexing                                                              | **Parity** | `packages/code-graph/`, `apps/server/src/codeIndex/`               | `native/loupe/ocaml/**`                     |
| Unified dev loop (`vp run dev:loupe`) & Reference Pack                                 | **Parity** | `scripts/dev-loupe.ts`, `scripts/loupe-reference-pack.ts`          | `apps/almagist/main.exe`                    |

## Phase 1 — Live Agent Loop & Daily Chat

| Surface                                                                                  | Status                                                          | Reference (`verify-astrolabe` / `astrolabe`)                                                | Native (`native/loupe`)                                                                                     |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Live server sync, `wss://`, DPoP `/ws` + media tickets, sleep/wake & multi-env           | **Wired (Live RPC)**                                            | `packages/client-runtime/src/rpc/`, `apps/server/src/ws.ts`, `almagistNativeParity.test.ts` | `rust/loupe-net/`, `ocaml/almagist_core/`                                                                   |
| Chat transcript streaming, scrolling & code copy                                         | **Parity**                                                      | `apps/web/src/components/ChatView.tsx`, `ChatMarkdown.tsx`                                  | `ocaml/almagist_chat/transcript_view.ml`                                                                    |
| Chat drag text selection & `t3-citation://v1` quote-to-composer citations                | **Wired (Live RPC)**                                            | `apps/web/src/components/chat/`, `ComposerPromptEditorTiptap.tsx`                           | `ocaml/almagist_chat/{text_selection,citation}.ml`                                                          |
| Interactive agent cards (`ask_question`, Plan, file-diff, subagent/workflow trees)       | **Wired (Live RPC)**                                            | `apps/web/src/components/chat/`, `lineage/`, `workflows/`                                   | `ocaml/almagist_chat/{ask_question,plan_card,file_diff,subagent_tree}.ml`                                   |
| Composer model/effort/mode pickers, queued/steering & attachments UI                     | **Wired (Live RPC)** _(needs native file picker for paperclip)_ | `apps/web/src/components/ComposerPromptEditor.tsx`, `composerContext*`                      | `ocaml/almagist_chat/{composer_view,picker,queue_bar,attachment}.ml`                                        |
| Sidebar thread lifecycle (create, rename, pin, snooze, settle, archive, projects, hover) | **Wired (Live RPC)** _(Ortac STM verified)_                     | `verify-astrolabe/features/sidebar-header.md`, `Sidebar.logic.ts`                           | `ocaml/almagist_shell/sidebar_{state,view}.ml`, `ocaml/loupe_ui/{interactive,popover_menu,modal_dialog}.ml` |

## Phase 2 — Git, Worktrees, Files & Server Terminals (Daily-Driver Milestone)

| Surface                                                                                  | Status               | Reference (`verify-astrolabe` / `astrolabe`)                                                         | Native (`native/loupe`)                                                                                       |
| ---------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Shared curved tabs, splits, linked tabs, drag ghost & drop zones                         | **Parity**           | `verify-astrolabe/features/panes.md`                                                                 | `ocaml/loupe_ui/pane_tree.ml`, `ocaml/almagist_shell/`                                                        |
| Frameless macOS chrome, traffic lights, sidebar resize & hover cursors                   | **Parity**           | `verify-astrolabe/features/theme-and-brand.md`, `sidebar-header.md`                                  | `rust/loupe-host/`, `apps/almagist/`                                                                          |
| `Branch_pr_bar`, worktree actions, Git commit/push & Diff PR review actions              | **Wired (Live RPC)** | `verify-astrolabe/features/pull-requests.md`, `BranchToolbar.logic.ts`, `GitActionsControl.logic.ts` | `ocaml/qeditor_ui/{branch_pr_bar,diff_view}.ml`                                                               |
| Live `FSEvents` file watch, safe external reload, File Explorer tree & project Search    | **Wired (Live RPC)** | `verify-astrolabe/features/repositories.md`, `ProjectContentSearchDialog.tsx`                        | `rust/loupe-host/src/fs_watch.rs`, `ocaml/qeditor_ui/{external_reload,file_tree_view,project_search_view}.ml` |
| Server-backed persistent PTYs (`Loupe_vt`) + full VT500/truecolor/alt-screen/Kitty CSI-u | **Wired (Live RPC)** | `apps/web/src/components/ThreadTerminalDrawer.tsx`, `almagistNativeParityPhase2.test.ts`             | `ocaml/loupe_terminal/vt/`                                                                                    |

## Phase 3 — Knowledge, Code Graph & Editor Intelligence

| Surface                                                                                 | Status                                                                          | Reference (`verify-astrolabe` / `astrolabe`)                                    | Native (`native/loupe`)                                                                             |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Live-Preview Markdown, GFM tables, Vim mode & multi-cursor                              | **Parity**                                                                      | `verify-astrolabe/features/vim-mode.md`, `project-docs.md`                      | `ocaml/qeditor_*`                                                                                   |
| 18-lexer stateful incremental Alabaster syntax highlighting                             | **Wired (Live RPC)**                                                            | `packages/shared/src/mercurianTheme.ts`                                         | `ocaml/qeditor_markdown/{syntax,syntax_cache,alabaster_palette}.ml`                                 |
| LSP overlays (diagnostics squiggles, hover, go-to-def/refs picker, completion)          | **Local/Mock** _(UI wired; server `languageServers.session` transport pending)_ | `verify-astrolabe/features/repositories.md`, `apps/server/src/languageServers/` | `ocaml/qeditor_ui/lsp_view.ml`                                                                      |
| Live editable Bases, Wiki `Doc_links`, Code-linked Canvas cards & inline `Canvas_embed` | **Wired (Live RPC)**                                                            | `verify-astrolabe/features/project-docs.md`, `canvas.md`                        | `ocaml/almagist_bases/{base_editor,doc_links}.ml`, `ocaml/loupe_canvas/{code_card,canvas_embed}.ml` |
| Live Code Graph stories (`Graph_story`, `Graph_filter`, `Graph_inspector`)              | **Wired (Live RPC)**                                                            | `verify-astrolabe/features/code-graph.md`                                       | `ocaml/almagist_graph/graph_{story,filter,inspector}.ml`                                            |
| Which-Key leader menu, keyboard navigation & Unified Palette (`Cmd+K`)                  | **Parity**                                                                      | `verify-astrolabe/features/which-key.md`, `keyboard-nav.md`                     | `ocaml/almagist_shell/`                                                                             |
| Rich chat renders (native GPU vector Mermaid diagrams & `Html_render_card`)             | **Wired (Live RPC)**                                                            | `apps/web/src/components/ChatMarkdown.tsx`                                      | `ocaml/almagist_rich/`                                                                              |

## Phase 4 — Preview, Devices, Settings & Native `.app`

| Surface                                                                                         | Status               | Reference (`verify-astrolabe` / `astrolabe`)                                          | Native (`native/loupe`)                                                        |
| ----------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Local macOS `WKWebView` underneath Metal (`PaintSurface`)                                       | **Parity**           | `native/loupe/ocaml/almagist_preview/Browser Preview.md`                              | `rust/loupe-host/src/webview_macos.rs`, `ocaml/almagist_preview/`              |
| Multi-tab Preview ownership/dialogs/presets + Mobile Device Panel + server `wss://` DPoP stream | **Wired (Live RPC)** | `apps/web/src/components/preview/`, `device/`                                         | `rust/loupe-preview/`, `ocaml/almagist_preview/{preview_tabs,device_panel}.ml` |
| Changes / Change Groups, Issues, Scheduled Tasks & Saved Views / Workspaces / Account           | **Wired (Live RPC)** | `verify-astrolabe/features/pull-requests.md`, `account-menu.md`, `SavedViewsMenu.tsx` | `ocaml/almagist_ops/`                                                          |
| Full 6-section Settings (Appearance, Providers, MCP, Environments, Keybindings, Usage)          | **Wired (Live RPC)** | `apps/web/src/components/settings/`                                                   | `ocaml/almagist_ops/settings_full.ml`                                          |
| macOS `.app` bundle packager + Dock badge & desktop notifications                               | **Wired (Live RPC)** | `scripts/build-loupe-app.ts` (`vp run dist:loupe:mac`)                                | `rust/loupe-host/src/notify_macos.rs`                                          |

## Phase 5 — Platform Expansion

| Surface                                                                       | Status                                                                              | Reference / Notes                                                         |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Option 3 Chromium CEF hook (BGRA surface upload + `Cef_backend` IPC protocol) | **Wired (Live RPC)** _(CEF binary helper download optional)_                        | `rust/loupe-host/src/surface.rs`, `ocaml/almagist_preview/cef_backend.ml` |
| Melange 7.0.1 32-bit JS `int` fixes & full pure-library JS gate               | **Parity** _(15 libs / 133 modules / 40 native test suites in Node)_                | `native/loupe/verify/melange/`                                            |
| Networked Yjs Sync v1 + Awareness presence/cursors (`qeditor_sync`)           | **Local/Mock** _(5-replica adversarial convergence proved; WS room wiring pending)_ | `native/loupe/ocaml/qeditor_sync/`                                        |
| Live Linux Wayland/X11 & Windows D3D11/WebView2 GUI hosts                     | **Local/Mock** _(Linux headless, Rust `fs_watch` & full formal matrix 100% green)_  | `native/loupe/rust/loupe-host/`                                           |
