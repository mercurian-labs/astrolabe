---
title: Vim mode
pillar: Workspace
summary: Vim's modes and motions in the composer, notes and project files, with an ex line, a vimrc and window keys.
order: 19
from: Astrolabe
surfaces: [web, desktop]
reach: Settings → Keybindings → Vim keybindings
walk: [vim-mode]
walked: "2026-11-27"
---

Vim mode is off until you ask for it, and turning it on asks you to type `:q`, which is how you know you meant it. Then the composer, [[project-docs|notes @edits]] and files in [[projects|Projects @edits]] all take Vim's modes and motions.

The composer starts each draft in insert mode, so typing a message works as always, and Escape switches it to the code font in normal mode. In notes and files, `:w` saves, and a code file adds keys for its language server. Typing `:` opens the command palette as an ex line: a substitution such as `s/hello/bye/` runs in the editor it came from.

Ctrl+W and a direction moves between places, as in the [[keyboard|keyboard menu @shares_keys_with]], and Space is the leader. Mappings, search patterns and the Escape timeout live in a vimrc kept on the server, so every device connected to it gets the same setup.
