---
title: Staleness markers
pillar: Understanding
summary: A kept board marks any code card whose cited file has changed since, or is gone from the project.
order: 5
from: Astrolabe
surfaces: [web, desktop]
reach: Code cards on a kept canvas
walk: [canvas, project-docs]
---

Diagrams die quietly: the code moves on and nobody notices the picture is wrong. Once you keep a [[canvases|canvas @guards]], each code card on it checks its citation against the project.

A card whose file changed since the commit it cites says **Changed since this commit**. One whose file left the project's head says **Gone from the project's head**. Cards that still match stay quiet.

That makes a kept board safe to come back to. When a card is marked, ask an agent to redraw that part from today's code, and the [[json-canvas|JSON Canvas @reads]] file in the project gets the update like any other change.
