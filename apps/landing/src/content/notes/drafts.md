---
title: Drafts
pillar: Knowledge
summary: Your edits to docs on a hosted repository's main branch wait in a draft until you open a pull request from it.
order: 14
from: Astrolabe
surfaces: [web, desktop, mobile]
reach: The draft's menu in a document's header
walk: [project-docs]
---

Docs on a repository's main branch shouldn't change because you fixed a typo in passing. When you edit a note, canvas or base in a hosted repository's main checkout, on its default branch, your edits go into your draft, and your checkout doesn't change.

Edits save as you type. You have one draft per repository, the same on every device connected to that computer, and only you see it. When you're ready, **Open pull request** in the draft's menu opens one on the host, a draft pull request where the host has them. **Discard draft…** throws it away. Nothing reaches the host before you choose.

Everywhere else, edits go straight to disk: another branch, a repository with no host, a plain folder, or a thread's worktree, where they travel with the thread's branch. A pull request opened from your draft counts as the documentation side of its [[change-groups|change group @reviewed_in]]. Kept [[canvases|canvases @lands]] follow the same rule as [[project-docs|project docs @governs]].
