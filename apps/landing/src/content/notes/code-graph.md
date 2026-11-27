---
title: Code graph
pillar: Understanding
summary: A live graph of the files a thread changed and what they connect to, from folders down to single definitions.
order: 3
from: Astrolabe
surfaces: [web, desktop]
reach: New linked tab → Graph (G), or a file's Open local graph
walk: [code-graph]
---

The **Graph** tab beside a chat draws the files its thread changed and what they connect to. Click a file to open it and move the graph there. Double-click a dot to show its neighbours, or right-click it to expand, show its contents, or centre on it.

**Graph settings** changes what you see: the level (folders, modules, files, definitions or members), how many steps out to go, and whether to follow uses, users, tests or dependencies. In Projects, any file has a local graph that can follow whichever file is in front.

Agents use the same view to explain things: they can show you a picture or a step-through [[visual-stories|story @tells]] in the Graph tab, and the work log records it. The graph is drawn from the [[code-index|code index @reads]], so it reflects the branch you're on. On a phone, the work log lists a story's steps.
