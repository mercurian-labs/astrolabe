---
title: Visual stories
pillar: Understanding
summary: Interactive step-by-step canvases where agents explain how a system works, what a change moved, and what users see.
order: 1
---

A diff shows which lines moved, not what happened to the system. Visual stories let an agent lay out a change on an interactive canvas in three views: **System** for how the parts fit, **Change** for what the pull requests moved, and **Effect** for what a person using the software will notice.

Every card in a visual story is grounded in real repository evidence. While drawing, the agent queries the [[code-index|code index @uses]] and [[language-servers|language servers @uses]] to cite exact files, symbols, and line numbers. Clicking any card opens that file at the cited line so you can verify the claim directly instead of taking prose on faith.

Boards are stored in open [[json-canvas|JSON Canvas @format]] files and can be edited by hand before you keep them in [[wikis|wikis @kept-in]] beside the code. Once kept, [[staleness-markers|staleness markers @guards]] flag any card whose cited code later moves or disappears.
