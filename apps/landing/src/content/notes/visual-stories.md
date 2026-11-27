---
title: Visual stories
pillar: Understanding
summary: Agents explain a change as a picture you can check, a canvas of cards and arrows or a step-through graph of the code it touched.
order: 1
from: Astrolabe
surfaces: [web, desktop, mobile]
reach: Ask the agent in any thread
walk: [canvas, code-graph]
---

A diff shows which lines moved, not what happened to the system. In Astrolabe you can ask an agent to show its work, and it answers with a picture instead of another wall of prose.

There are two kinds. A [[canvases|canvas @shown_as]] is a board of cards, groups and arrows, laid out for you, where a code card cites a file and line. A [[code-graph|code graph story @shown_as]] walks the files a change touched one step at a time, with a caption per step and **Previous step** / **Next step** to move through it.

Both are grounded in the same tools you use. The agent reads the [[code-index|code index @uses]] and asks the [[language-servers|language servers @uses]] before it draws, and clicking a code card opens that file at the cited line. Keep a board you want to remember in the project, where [[staleness-markers|staleness markers @guarded_by]] mark any card whose code later changes.
