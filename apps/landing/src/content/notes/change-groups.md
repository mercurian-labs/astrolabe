---
title: Change groups
pillar: Shipping
summary: Bundle code pull requests, wiki amendments, and visual stories from multiple threads into one coordinated review unit.
order: 10
---

A single feature often spans several threads, multiple repositories, and documentation updates. Reviewing those pull requests in isolation makes it easy for docs to fall behind or for half a change to merge without its counterpart. Change groups tie them together into one unit of review.

A change group gathers pull requests produced by parallel [[agents|agents @collects]] alongside any [[amendments|wiki amendments @bundles]] and kept [[visual-stories|visual stories @ships]]. Each pull request still lives and gets reviewed in its own repository, while the group tracks whether every piece is ready and flags when documentation has fallen behind the latest commits.

Turning on **Merge with the code** ensures updates to [[wikis|wikis @updates]] merge automatically when the code pull requests land, keeping team knowledge synchronized with main.
