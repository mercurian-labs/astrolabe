---
title: Typed links
pillar: Knowledge
summary: Plain-Markdown wikilinks with inline relationship tags like @depends-on that turn prose notes into a queryable graph.
order: 5
---

A plain link tells you two notes are related, but not how. Astrolabe extends standard wikilink syntax with an inline relationship tag written directly in the Markdown: `[[Rounding|rounding @depends-on]]`. The file remains readable plain text, and existing tools like Obsidian still follow the link cleanly.

Typed links live inside [[wikis|wikis @part-of]] and give every connection explicit meaning such as `@depends-on`, `@decided-in`, `@guards`, or `@uses`. On the page, the relation renders as a quiet label beside the link without cluttering the prose.

Because the relationship sits right in the Markdown, [[bases|Bases @enables]] can filter the vault by link type to answer concrete questions like every module that depends on a billing invariant. Those same typed edges guide [[skills|skills @guides]] so agents traverse only the dependencies a workflow actually needs.
