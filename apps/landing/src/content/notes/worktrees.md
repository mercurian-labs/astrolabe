---
title: Git worktrees
pillar: Code
summary: Per-task isolated git checkouts so parallel coding agents never collide on files, branches, or build state.
order: 9
---

Running more than one coding agent against a single working directory creates instant friction: uncommitted edits collide, branches flip mid-test, and build caches corrupt. Astrolabe gives each task its own git worktree on a dedicated branch so parallel [[agents|agents @run-in]] work side by side without interfering.

Because every worktree is a standard git checkout on disk, your normal terminal commands, tests, and editors work there without extra wrappers. In Astrolabe's Projects view, switching to a thread's checkout shows its uncommitted changes, branch diff, and live editing state immediately.

Both the branch-aware [[code-index|code index @tracks]] and per-checkout [[language-servers|language servers @runs]] stay scoped to each worktree, so type errors, symbol references, and file graphs always reflect the exact branch you or an agent are looking at.
