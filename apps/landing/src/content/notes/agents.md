---
title: Agents
pillar: Agents
summary: Run Claude Code, Codex, Cursor, and any ACP agent side by side in one workspace using your own local accounts.
order: 8
---

Astrolabe drives the coding agents already installed on your machine, including Claude Code, Codex, Cursor, Grok, OpenCode, Antigravity, Muse Code, Pi, and any agent that speaks ACP. Your code goes straight to the provider you chose, signed in with your own accounts and no middleman proxy.

Each agent runs in its own tab with clear status indicators showing when it is working, waiting for input, or finished. Parallel tasks run inside isolated [[worktrees|git worktrees @isolates]] so multiple agents can edit different branches at once without stepping on each other.

Inside any thread, agents invoke your team's [[skills|skills @runs]], hand off subtasks across providers, and collect their pull requests into [[change-groups|change groups @delivers]]. Routine work can also kick off unattended through [[automations|automations @triggers]].
