---
title: Code index
pillar: Code
summary: A branch-aware symbol, definition, and import index shared by people in the editor and agents running in threads.
order: 2
---

Searching a large repository with plain text grep wastes tokens and misses structure. Astrolabe maintains a branch-aware code index that records definitions, imports, and references across every file so both you and your agents start from the same structural map.

The index works alongside [[language-servers|language servers @pairs-with]]: the index gives fast repository-wide outlines, callers, and file dependency graphs, while the language server supplies exact compiler types and diagnostics. Because the index tracks each checkout independently, parallel [[worktrees|git worktrees @tracks]] never pollute each other with symbols from the wrong branch.

Agents query the code index when grounding [[visual-stories|visual stories @grounds]] in real file and symbol citations. The same indexed facts also feed [[bases|Bases @feeds]], letting teams combine wiki documentation with live code structure in a single queryable view.
