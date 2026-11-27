---
title: Staleness markers
pillar: Understanding
summary: Automatic drift detection on kept visual stories that flags any card whose cited file or symbol has changed or disappeared.
order: 13
---

Most architecture diagrams die within a month of being drawn because nobody notices when the code underneath moves on. Staleness markers close that loop automatically on every board kept from [[visual-stories|visual stories @guards]].

Each card on a kept canvas records the files, symbols, and line spans cited when the agent or author built it. As commits land in the repository, Astrolabe checks those citations against the [[code-index|code index @watches]]. If a referenced function is renamed, edited substantially, or deleted, the affected card marks itself stale right on the board.

Because boards live inside [[wikis|wikis @kept-in]], stale markers show up during review and maintenance, letting you ask an agent to re-verify the diagram against the new code instead of trusting an outdated picture.
