---
title: Language servers
pillar: Code
summary: The same language servers answer you in the editor and your agents in their threads, on the same checkout.
order: 8
from: Astrolabe
surfaces: [web, desktop]
reach: Any file in Projects, once you trust the project
walk: [repositories]
---

Point at a name and its language server shows what it is. Go to its definition, find every reference, rename it, and see problems as you type. A project's language servers start once you trust it, because they run code from the project.

An agent that needs the same answer asks the same server at the same checkout, instead of guessing from the lines it happened to read, and its work log shows what it found. Answers come from the branch in front, so each of your [[worktrees|worktrees @scoped_to]] gets its own.

Astrolabe sets up servers for TypeScript, Python, Rust, C and C++, Java, Swift, Elixir and more, configured per project. Inlay hints, code lens, inline diagnostics and semantic colours are switches under Appearance. Servers pair with the [[code-index|code index @pairs_with]] and power the editor in [[projects|Projects @powers]].
