# Visual replies and MCP apps

Agents can render self-contained HTML visuals (charts, tables, image collages, mockups), interactive [canvases](#canvases), and MCP Apps inline in a thread on web, desktop, and mobile.

## Visual replies (HTML renders)

Ask an agent for a visual (e.g. "show this as a chart" or "make a collage of these screenshots"). Diagrams of boxes and arrows are drawn as [canvases](#canvases). The rendered page appears above the agent's reply, adapts to your light/dark theme, and runs sandboxed away from your Astrolabe session.

- **Local images**: Embedded when published so they stay intact even if the original files move or are deleted.
- **Preview browser**: Before publishing, agents verify their visual with Astrolabe's bundled headless Chromium (~120 MB one-time download, shared with [remote browser tabs](./remote-access.md#browser-host-setup)).
- **Network restrictions**: Previews can load public CDN assets but block private/local-network IPs. If Clash/Mihomo fake-IP DNS causes CDN loads to fail, inline the resource, add the host to `fake-ip-filter`, or switch proxy DNS to `redir-host`.

## Canvases

When a flow, an architecture, or a set of dependencies is easier to see than to read, an agent draws it as a canvas in the thread, with or without being asked: cards, arrows and sections, laid out for it. A card can hold text, a link, or a place in your code. Click a code card to open the file at that line.

The agent shows a canvas inside its reply, beside the text that explains it: the whole board, or one named section of it with the rest dimmed, written `![[Name.canvas]]` or `![[Name.canvas#Section]]`, the way a note embeds a canvas. A `[[Name.canvas#Section]]` link does the same as a chip. Click either to open the board in the right panel, on that section, where you can drag and scroll to pan, pinch or Ctrl-scroll to zoom, and click the zoom percentage to see the whole board. Every canvas a turn drew is also listed at the foot of the reply, even when the reply shows none of it: expand one to use the board in place, or open it in the right panel. On the phone, tap a canvas to do the same.

**Edit board** in the board's menu (☰ at its top right), or E with the board focused, opens the canvas in the right panel ready to change: move and add cards as on any [canvas](project-docs.md#edit-a-canvas). The copy in the chat stays read-only and shows your edits as you make them. Your edits save into the thread, and the composer shows an **Edited** pill for each board you changed: with your next message the agent sees those boards as you left them. Click a pill to open its board, or remove it (×) to keep that board's edits from the agent; editing the board again brings the pill back. **Read-only** in the same menu turns it back off. The menu also jumps to a labelled section, asks the agent about the board, and keeps it in the project.

A canvas stays in its thread and is deleted with it, unless you keep it. **Keep in the project…** in the board's menu or at the foot of the reply, or **Keep** on the phone's board, lets you add a comment, then **Add to chat** puts the canvas in the composer as a chip. Say what you want done with it, invoke any skill you like, and send: the agent can save it into the project as it looks in the thread, on the thread's branch. On a computer, ⌘Enter or Ctrl+Enter adds it and sends. **Place in the project** does the saving yourself: it asks for a name, with a folder before the name if you want it in one, and which of the project's repositories when it has several. In a thread with its own worktree, the canvas is written there for you to commit with the thread's other changes. In a hosted repository's main checkout it goes to your draft, which reaches the host when you open a pull request from it; anywhere else it is written on disk (see [Where your edits go](project-docs.md#where-your-edits-go)). Either way the thread's canvas stays as it was. Code cards link to the code in their own repository.

A kept code card is a link to that file at a commit your remote has, so it works outside Astrolabe too. If the thread's commit isn't pushed, the link goes to the nearest commit that is, and Keep tells you the code there may differ. A card becomes plain text, naming the file and commit, if the file isn't in a pushed commit or the repository has no remote, or on a server such as Bitbucket Data Center that has no such link.

Canvases use the open JSON Canvas format.

## MCP apps

MCP servers supporting the [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) standard render interactive UIs directly below their tool calls (supported on Codex and Claude Code 2.1.301+ on up-to-date Astrolabe servers).

- **Safety**: Astrolabe asks before an MCP app runs non-read-only server tools, posts messages to the thread, opens links (mobile), or saves files. Navigating away from its own page stops the app.
- **Session requirement**: Apps remain viewable after a turn ends, but interacting with them requires the thread's agent session to be running.
- **Full screen**: Expand an app full screen and press `Esc` (or the corner button) to return to the thread.
