---
title: JSON Canvas
pillar: Understanding
summary: The open, plain-text format behind every canvas, so boards diff in git and open in Obsidian unchanged.
order: 4
from: Astrolabe
surfaces: [web, desktop, mobile]
reach: Any .canvas file in a project
walk: [canvas]
walked: "2026-11-27"
---

Whiteboard tools that keep diagrams in their own format leave them outside the repository, where they go stale and can't be reviewed. Astrolabe writes every [[canvases|canvas @format_of]] as a JSON Canvas file, the open format Obsidian uses.

Files are written the way Obsidian writes them, so a board diffs cleanly, travels through a pull request, and opens in Obsidian as it is. Astrolabe's own extras sit under a key Obsidian leaves alone.

Cards keep the file, line and commit they cite, which is what lets [[staleness-markers|staleness markers @enables]] notice when the code moves on. A `.canvas` file anywhere in a project opens as a board among your [[project-docs|project docs @part_of]].
