---
title: Wikis
pillar: Knowledge
summary: Obsidian-modeled linked Markdown notes stored in git so team decisions and invariants replace bloated prompt files.
order: 4
---

Single monolithic prompt files rot quickly and load irrelevant rules into every turn. Astrolabe stores your team's architecture notes, invariants, and runbooks as small, plain-text Markdown files in git, modeled directly on Obsidian vaults. You can open the same folder in Obsidian, edit it in Astrolabe, or inspect it with standard git tools.

Notes connect through [[typed-links|typed links @structures]] that describe why two concepts relate, turning a flat docs folder into a traversable graph. Over that graph, [[bases|Bases @queries]] run live filters that pull only the notes relevant to a task instead of dumping an entire handbook into context.

Agents read wiki links before changing code and propose updates as reviewable [[amendments|amendments @governs]] rather than silent writes. Those documentation pull requests travel inside [[change-groups|change groups @merges-with]] so wiki updates land in lockstep with the code they describe.
