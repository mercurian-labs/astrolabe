---
title: Git worktrees
pillar: Code
summary: Each task can get its own checkout on its own branch, across every repository it needs, so parallel agents never collide.
order: 9
from: T3 Code
surfaces: [web, desktop, mobile]
reach: New worktree, beside the composer's workspace picker
walk: [repositories]
---

Two agents in one working directory trip over each other: edits collide, branches flip mid-test. A thread can start in a new worktree instead, a real git checkout on its own branch, so [[agents|agents @isolates]] work side by side.

When a project covers several repositories, the thread gets a folder laid out like the project, with a worktree of each repository you pick, all on the thread's branch. Another repository can join a running thread later.

Worktrees are ordinary checkouts, so your terminal, tests and editor work there as usual. [[projects|Projects @listed_in]] numbers them, shows each one's changes, and keeps or deletes them. The [[code-index|code index @tracks]] and [[language-servers|language servers @scoped_to]] follow each one, so what you and your agents see matches the branch.
