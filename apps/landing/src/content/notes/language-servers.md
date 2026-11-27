---
title: Language servers
pillar: Code
summary: Shared LSP instances that give live hover types, definitions, diagnostics, and references to both your editor and coding agents.
order: 3
---

Point at a symbol in Astrolabe and its language server shows its signature, documentation, and diagnostics. Jump to a definition or list every reference in the repository. When an agent needs the same answer, it queries the exact same language server on the exact same checkout instead of guessing from partial file reads.

Language servers pair directly with the [[code-index|code index @pairs-with]]. The index handles fast branch-wide structure and import graphs, while LSP provides full semantic accuracy for TypeScript, Python, Rust, Go, and other languages. Each server runs scoped to its branch inside [[worktrees|git worktrees @runs-per]], so type checks and references always match the checkout an agent is modifying.

Every definition lookup and reference trace appears in the agent work log and helps ground [[visual-stories|visual stories @grounds]] in verified symbols rather than memory.
