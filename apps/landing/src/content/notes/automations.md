---
title: Automations
pillar: Shipping
summary: Agents that start on a schedule or a webhook, and wake when their pull request's checks finish or someone comments.
order: 21
from: T3 Code
surfaces: [web, desktop]
reach: Settings → Scheduled tasks
---

Not every task needs you to open a chat first. A scheduled task runs a prompt on a timer, such as every weekday morning, or when a webhook calls it. An [[agents|agent @started_by]] can also watch its own pull request and wake when checks finish or a reviewer comments.

Scheduled runs use the same [[skills|skills @runs]] you use by hand, so triage, review and test fixes follow your team's conventions instead of one-off prompts. Each run is an ordinary thread, with its work log, branch and pull requests, which join their [[change-groups|change groups @lands_in]].

For work in stages, such as triage, a fix, your approval and a release, workflows chain agents, plain code, schedules, webhooks, issue and pull request events, and questions to you into one run that survives restarts. Workflows are an early Labs feature.
