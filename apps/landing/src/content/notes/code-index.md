---
title: Code index
pillar: Code
summary: Each file's definitions and imports, kept per branch, that you and your agents search instead of grepping.
order: 7
from: Astrolabe
surfaces: [web, desktop]
reach: Settings → Projects → a project → Code index
walk: [code-graph, repositories]
---

Searching a large repository with plain text wastes an agent's time and misses structure. Astrolabe keeps an index of every file's definitions and imports, for each branch across your [[worktrees|worktrees @tracks]], so a worktree never sees another branch's symbols.

Agents use it to find where a name is defined and who uses it, to outline a file or folder, and to see how files import each other, before they read a single line. You see the same facts as the [[code-graph|code graph @feeds]] and a file's local graph.

In [[bases|Bases @feeds]], each code file carries what the index read: its language, line count, package, whether it's a test, and its definitions, and its imports become links you can filter on. Turn indexing on per project, and see its storage under Maintenance.
