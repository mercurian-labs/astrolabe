---
title: Typed links
pillar: Knowledge
summary: A link can say what it means, with an @ word in its text, and bases can ask for links of a type.
order: 12
from: Astrolabe
surfaces: [web, desktop, mobile]
reach: "Type @ inside a link"
walk: [project-docs]
walked: "2026-11-27"
---

A plain link says two notes are related, not how. In Astrolabe a link can carry a type: add an `@` word to its display text, as in `[[Rounding|the rounding rule @depends_on]]`. Types can be anything, a link can have several, and typing `@` inside a link suggests the ones the project already uses.

When you read the note, the word stays where you wrote it, marked, without its `@`. Hovering the link previews the note and its types. The file stays plain Markdown, so Obsidian keeps the link working and simply shows the word.

Types turn [[project-docs|project docs @structures]] into a graph you can ask questions of. [[bases|Bases @queried_by]] add `file.linksOfType()` and `file.backlinksOfType()`, so a base can list everything that depends on a note. Every link on this site is typed the same way: hover one to see.
