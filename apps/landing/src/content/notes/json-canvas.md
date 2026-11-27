---
title: JSON Canvas
pillar: Understanding
summary: The open, plain-text file format behind Astrolabe canvases so visual stories live cleanly in git and open in Obsidian.
order: 12
---

Proprietary whiteboard formats trap architecture diagrams outside the repository, where they go stale and cannot be diffed or reviewed alongside code. Astrolabe stores [[visual-stories|visual stories @format]] as standard JSON Canvas files, an open plain-text specification supported natively by Obsidian and other canvas tools.

Because every card, section, edge, and bend coordinate is structured JSON, a board commits cleanly into [[wikis|wikis @stored-in]], travels through pull requests, and stays readable even without Astrolabe installed. You can refine layout by hand on desktop or phone and open the exact same file in Obsidian at any time.

Cards also store lightweight symbol and file references in metadata, which allows [[staleness-markers|staleness markers @tracks]] to verify whether the underlying code still matches what the diagram describes.
