---
title: Links across folders
pillar: Knowledge
summary: A link finds its note in any folder of the project, and an ambiguous one is marked instead of guessed.
order: 11
from: Astrolabe
surfaces: [web, desktop, mobile]
reach: "Type [[ in a note"
walk: [project-docs]
walked: "2026-11-27"
---

A project can cover several repositories and plain folders, and its [[project-docs|docs @links]] can link across all of them. `[[Name]]` looks in the linking note's own folder first, as Obsidian does, then takes the one note with that name in any other folder.

If several other folders have it, the link is ambiguous: it's marked, opens nothing, and tells you which folders fit. It is never picked silently. To point at one, put the folder's key first, as in `[[handbook:Spec]]`; when `[[` suggests a note from another folder, picking it writes the key for you.

Hover a link to preview the note, or press and hold on a phone. Backlinks count links from every folder, and a link can also carry a [[typed-links|type @combines_with]]. Moving or renaming a document rewrites the links to it across folders.
