---
title: Bases
pillar: Knowledge
summary: Live YAML-defined views that filter wiki notes, typed links, and code index facts for both people and agent skills.
order: 6
---

A Base is a live query saved as a plain YAML file inside [[wikis|wikis @lives-in]], compatible with Obsidian's Base format. Instead of maintaining manual index pages that drift out of date, a Base computes its table on demand from the current state of the vault and repository.

Astrolabe extends Bases to read [[typed-links|typed links @reads]] and combine them with facts from the [[code-index|code index @queries]]. Before refactoring a core rule, you can open a Base that lists every note linked with `@depends-on` or `@decided-in`, sorted by last change, and preview each referencing line immediately.

Bases are not only for human browsing. They act as a live knowledge backend that [[skills|skills @powers]] query at runtime, returning a focused, deterministic slice of team knowledge right when an agent needs it.
