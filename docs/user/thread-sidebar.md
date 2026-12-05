# Working with threads

Use a new thread for a separate task. Choose **New worktree** when its code changes
need a separate branch and working directory. Threads in the same checkout share its
branch, so Almagist refuses a branch switch there while one of them is working.

## Resize or hide the sidebar

On web and desktop, drag the sidebar's right edge to resize it. Continue left past its minimum
width to preview hiding it, then release to keep it hidden. Dragging back right before releasing
shows it again and continues resizing.

Move the mouse to the middle of the left window edge to find a handle. Drag it right or click
it to show the sidebar again. Dragging back to the edge before releasing hides the preview
and leaves it hidden. The sidebar toggle and shortcut still keep it open.

## Start a thread

On web and desktop, **New thread** opens the project picker when you have more than one
open project in the default or project-grouped sidebar. Archived projects don't count. **Shift-click** to start in
the current project, or use a project's own new-thread action. A new thread carries
your model and mode selections, unless the destination project has its own model default.
Its branch and workspace mode come from your configured defaults. To continue in
an existing worktree, use **New thread in this worktree** from the branch toolbar.
While the sidebar is filtered to one project, the sidebar's **New thread** button
starts the thread in that project instead of asking which project to use.

On mobile, **New thread** starts in the current thread's project, or else in the
project the thread list is filtered to, or else in the last project you opened
or chose on that device. If none is available, the project picker opens. Turn
off **Settings → General → Use last project** to choose a project every time.
When you pick a project that is on more than one machine, the thread starts on
a connected one if any is connected.

When you change a new thread's project, T3 Code stays in the current environment
if that project exists there. Otherwise it selects an environment that has it.

### Start without a project

A thread does not need a project. To start one without a project, click **or
start without a project** under a new thread's heading, pick **No project** from
the project menu in that heading or from **New thread in...** in the command
palette, or press `mod+alt+n`. On mobile, pick **No project** from the project
list. It starts on your current machine; before sending, pick another machine
from the machine menu to move it there. To move a draft into a project, pick the
project in the heading.

Each thread without a project works in its own folder under `~/.almagist/scratch` (the
`scratch` folder of your T3 data directory), named after its date, the first words
of its first message, and a short id, like
`2026-09-25-convert-these-pngs-to-webp-a1b2c3d4`. Deleting a thread keeps its
folder, so the files the agent wrote stay until you delete them. Branch, worktree, and diff controls stay hidden because
these folders are not Git repositories. This is unavailable when the data
directory itself sits inside a Git checkout.

When the work grows into something real, pick **Turn into project** from the
thread's menu. The thread's folder becomes a project where it is, so nothing
moves and the agent keeps working in the same place. Other threads in that folder
move with it. Rename the project in its settings, and use **Initialize Git** to
get branch and diff controls.

### Start in the background

In a desktop browser or the desktop app, press `Cmd+Enter` on macOS or `Ctrl+Enter`
on Windows and Linux to start a new thread and immediately open another draft. The
next draft keeps the workspace mode and base branch you selected. With **New
worktree**, each background submission creates its own worktree.

To send the same prompt to several models on web or desktop, **Shift-click** models
in a new thread's model picker to add or remove them. A regular click returns to a
single model. Choose a base branch and send. Each selection starts a separate thread
and worktree while you stay in the new thread composer. This requires a Git project.

## Read the thread list

A thread's branch and agent show under its title only when they differ from your defaults, beside
its pull request and **Draft** for an unsent message. Hover a row for its full context.

## Tabs and splits

Agents, Projects and Changes share one set of tabs on this device: chats, files,
changes, documents, pull requests and a thread's terminals and browsers can stand side by side,
and every tab splits. Switching sections from the icon rail, the keyboard menu or the Command
Palette changes what the sidebar lists, not the tabs or which one has focus. In Agents, the thread
selected in the sidebar is the one whose chat (or one of its linked tabs) has focus; with a
document, a file or a pull request in focus, none is. Drag a tab to a pane's edge to split it, or
onto another pane's tabs to move it there; the highlight says which split you'll get. Dropping a
tab right at the far left or right edge of the panes opens a new column the whole height of them.

What opens beside the tab you're reading (a note or change group from a chat, a run beside its
file, a chat's diff) joins the pane next to it as a tab when there is one that isn't
showing a chat. Otherwise the pane splits while both halves stay wide enough, and the view opens
as a tab in the same pane when they wouldn't, so a narrow window keeps one pane and a wide one
keeps two. Set **Settings → General → Panes → Open beside** to **As a tab** to never split for
these; a file's local graph still gets one pane beside it, and a chat's linked tabs follow
the side pane setting below. **Open to
the right** always splits. Clicking a document or file in the sidebar shows it in the focused
tab, except over a chat: then it goes beside the chat the same way, showing in place of what
the pane next to it was showing.

The **+** at the end of a pane's tabs, or `mod+t` in the focused pane, opens a New tab, as a
browser does. It offers a new chat, a document, a project's file or changes, and a change
group, each with a letter key; what you pick takes the New tab's place.

Clicking a thread in the sidebar shows it in place of the chat in front, as following a link
does in a browser tab, so tabs don't pile up as you move between threads. The chat you left waits
in that tab's history with its terminal, browser and other linked tabs: Back brings it back as you
left it, and so does opening it again. Option-click or middle-click a thread, or pick **Open in new
tab** from its menu, to open it in a new tab beside the chat in front instead. A thread already
open in a tab comes to the front there, so a thread is never open twice, and a focused New tab
takes the thread in its place. Search, `:b`, new threads, forks and links to a thread open the same
way as a click. Drag a thread onto a pane's tabs to open it where you drop it (a selection of
threads goes together).

A chat, file or document tab remembers what it showed. The arrows at the start of its header go
back and forward in that tab; `mod+[` and `mod+]`, or Space `t` `h` and `t` `l`, do the same in
the focused tab. Closing a tab forgets its history, and the linked tabs of chats it could have
gone back to close with it.

`mod+j` opens and hides the terminal of the chat in focus, from the chat or from the terminal
itself. It splits the chat's whole pane down, or joins the pane already below it as a tab, and
takes focus; hiding it hands focus back to the composer, keeps its output, and `mod+j` brings it
back where it stood. If it stands behind another tab or a maximized pane, `mod+j` brings it forward
instead, even with a New tab or a document in front of it in its own pane. With a file, a document
or any other tab in focus in another pane it does nothing, even with a chat showing there.

**Settings → General → Panes** sets where the terminal and a chat's side tabs open, what the side
pane opens on for a thread with nothing in it yet, and where a pane's **+**, the new tab shortcut
and a new linked tab add a tab.

### Linked tabs

A thread's terminals, browsers, diff, files, pull request, Graph and Lineage are linked to its
chat, and show only while that chat is in front: bring another chat to the front and the pane beside it shows
that thread's tabs instead. With two chats in front in different panes, the linked tabs follow
the one you clicked last. Linked tabs stay in their own pane beside the chat, so you can't drop
one into the chat's tab bar unless **Settings → General → Panes** opens them as tabs. Closing a
chat closes its linked tabs; the thread keeps its terminals and browsers for the next time you open
it.

The button at the end of the chat's header manages its linked tabs. With none, it adds one: a
linked New tab offering the thread's surfaces (Browser, Terminal, Files, Diff, Pull request and
the rest), and the one you pick takes its place; **Side pane opens on** can open a fixed surface
instead. A terminal you hid with `mod+j` leaves this button as it was. Once a chat has linked tabs, the button shows how
many and opens a filter of them. Tick or untick a tab to show or hide it, use its trash icon to
delete it, or use **Show all**, **Hide all** and **New linked tab** below the list. Space `t` `n`
opens a linked New tab directly, and `mod+alt+b`, or Space `p` `r`, hides what's showing or
brings it back.

Hiding sets a tab aside rather than closing it: it stays hidden until you tick it again or open
it from the chat. Deleting closes it for good: a terminal closed this way ends, and the tab does
not come back. A linked tab's ✕ does the same, except on the terminal `mod+j` opens: its ✕ hides
it with its shells still running, and `mod+shift+t` brings it back with its output. Delete it from
the filter to end them. A New tab opened with a pane's **+** stands on its
own, even beside linked tabs, and stays where it is when another chat comes to the front.

A linked tab and its owner carry the same chain mark; hover it to see what it belongs to.
Everything else (chats, documents, project files and changes, change groups) stands on its
own. To keep a thread's file, diff or pull request whichever chat is in front, right-click its
tab and choose **Open as its own tab**: a file becomes the project's file, the diff the
checkout's uncommitted changes, and the pull request its own tab, in the same place.

A change group's **Open as a tab group** links its pull requests to the group, so they show
beside every thread in the group and no other.
The sidebar's toggle is in the top-left corner, above the icon rail (after the window buttons in the macOS app).

## Pin and reorder threads

Pin a thread from its menu to keep it above your active work.

On web and desktop, unpinning, settling, snoozing, and archiving a thread each show
a notification with **Undo** for five seconds. Undo restores the thread's previous
state, including its pinned position, and reopens an archived thread you were
viewing. Discarding an unsent draft from the sidebar works the same way: Undo brings
back its text and attachments. `mod+z` triggers the most recent Undo, even from the composer; see
[Keybindings](./keybindings.md#commands-with-special-behavior).

On web and desktop, you can also drag files from your computer onto any thread row:
the thread opens and the files are attached in its composer, ready for
your next message. The same per-message file limits apply as when attaching
files directly; see [Attach files](./composer.md#attach-files).

On web and desktop, pinning or unpinning a thread keeps the sidebar at your current
scroll position instead of following the thread to its new place in the list.

Pinning does not prevent automatic settlement. Settling a thread removes its pin.

On web and desktop, drag a thread between sections to change its state. Drag a thread up into
the pinned section to pin it at the spot you drop it; drag a pinned thread down into the active
list to unpin it. Dragging a thread onto the **Settled** header settles it, and dragging a settled
thread into the active list un-settles it. A snoozed thread can be dragged out of the snoozed
shelf, which wakes it, but threads cannot be dragged into the shelf because snoozing needs a wake
time. Dragging a pinned thread out of the pinned section does not ask for unpin confirmation.
While you have pins, the **Pinned** and **Active** labels stay as headings; otherwise they appear
only while dragging, without moving the rows. The
other rows slide aside to show where the thread will land. When you cross into another section,
the dragged thread shows the action the drop performs, with its icon: **Pin**, **Unpin**,
**Settle**, **Un-settle**, or **Wake**. Its status and hover actions hide during the drag.
Reordering within the same section shows no badge. When there are no pins, drag to the top
edge to pin a thread. Section labels stay readable for the whole drag, and the section the
thread is over takes the accent color. Section labels also
identify empty sections and a collapsed settled shelf.

Drag within the pinned or active section to change its order. Other rows slide aside to show the
spot where the thread will land. Drops into either section keep the position you choose. On
mobile, open a thread's menu and choose **Arrange threads**. Drag a handle within or between
**Pinned** and **Active** to reorder, pin, or unpin. Drop onto the **Settled** divider to
settle a thread. The dragged card shows the action before you release it. Expand **Snoozed**
or **Settled** to drag a parked thread back into either live section. Each drop saves; close the sheet to return to the thread list.
**Move up** and **Move down** are also available in the thread menu. The server
saves the order, so it survives a refresh and appears on your other connected devices.

On web and desktop, the list also animates section changes made with thread actions such as
**Pin**, **Settle**, and **Snooze**. These transitions respect your system's reduced-motion
preference. While dragging, rows follow the insertion gap without replaying a second transition
after the drop.

New threads appear above the active threads you have arranged. Settling clears a thread's active
position, so using **Un-settle** returns it to the top. Pinning and snoozing preserve its active
position until you move it again. Thread activity does not change the order. The settled shelf
continues to use settlement time.

If dragging is unavailable for one environment, update the T3 Code server running in that
environment. Pinned and active reordering require server support. Threads from older servers keep
their default order until the server is updated.

To generate a fresh title from the conversation, open a thread's menu and choose
**Regenerate title**. The action is unavailable while title generation is in progress
or when the connected environment needs a server update.

To change how titles are written, add **Thread title instructions** in **Settings → Threads →
Text generation**, under Advanced, such as a length limit or an identifier to put first. They apply to new and
regenerated titles. Select a project to give it its own instructions.

Agents connected through T3 Code can use the same server-owned metadata workflow to
rename a thread, regenerate its title, or link and unlink a pull request. These changes
appear on web, desktop, and mobile without requiring the originating browser to remain
open.

### Fold working threads (beta)

Threads that are working or waiting on work they will resume from move into a collapsed
**Working** section below the active list.
That includes subagents, watched pull requests with checks still running, Claude monitors and
`sleep` timers, and background commands or other monitors the agent says it is waiting on. A dev server or other process an agent leaves running does not keep a thread
there. A thread returns to the top of the active list when it finishes, fails, or needs an approval or
answer. The Working section lists the thread you last sent work to first. Pinned threads stay in
the pinned section.

This is on by default. Turn it off with **Settings → General → Working section** on web and desktop,
or **Settings → General → Working section** on iOS and Android. Each device keeps its own
choice.

While this is on, the active list is ordered by when each thread last came back to you, so you
cannot drag or move threads within it. Your saved order returns when you turn it off.

## Settle finished work

Choose **Settle thread** from its menu to move finished work out of the active list
without deleting the conversation. **Un-settle thread** restores it to active work
and prevents automatic settlement until new activity resumes the usual rules.
Manually settling an idle thread dismisses unanswered async questions without
sending an answer or restarting the agent. Settling also closes the thread's
terminals that wait at an idle prompt, and keeps their output. A terminal that
runs a command, such as a dev server, stays open unless its action has **Stop this action
when the thread settles** enabled in Settings > Projects > Actions. You can also set
`"stopOnSettle": true` on a `almagist.json` action and import it there. Start the command through
that action so T3 can stop its terminal and child processes. Commands started through an
agent's own shell tools are managed by the provider.

You can settle or snooze a thread while its environment is offline. The thread shows
**Pending** (**Waiting to sync** on mobile), and the change is sent when the environment
reconnects. Undo, Un-settle, or Wake before then cancels it. If the thread changed there in
the meantime, the environment's state wins and your change is dropped. A thread with a
pending settle cannot be snoozed until it syncs.

To reclaim disk space from settled work, turn on **Run in the thread's worktree when the
thread settles** for one of the project's actions, or set `"runOnSettle": true` on a
`almagist.json` script, for example `cargo clean`. It runs each time a thread in its own
worktree settles, manually or automatically, even if a terminal there still runs a
command such as a dev server. Threads in the project's main checkout skip it. Its terminal
closes when the command succeeds and stays open when it fails.

On web and desktop, press a thread's **Settle** button and drag up or down to
settle every thread in that section between it and the one you release on.
The **Un-settle** and **Wake** buttons work the same way in their sections.
Press `Escape` while dragging to cancel.

By default, environments settle inactive threads after seven days and settle
threads whose pull request merged. A closed pull request can also settle an idle
thread. An empty thread's inactivity counts from when it was created.
Work in progress, pending questions or approvals, and background work the agent
is waiting on prevent automatic settlement. An open pull request does not prevent inactivity
settlement unless you turn on **Keep threads with a PR** in **Settings → Threads**,
but an old closed or merged pull request does not settle work you
resumed after it closed. Your own messages count as resuming, and so does a
message an agent sends with `t3_thread_send` or `almagist thread send`. A turn that finished
background work or a pull request watch starts on its own does not.

To keep one thread out of the settled shelf no matter how long it sits idle, open its menu,
choose **Auto-settle behavior**, and pick **Never**. The current option is checked. Pick
**Follow settings** to return to the rules in **Settings → Threads**. While those rules are off,
a thread on **Follow settings** does not settle automatically either. Manual settle, snooze, and
archive still work while it is set to **Never**.

Change these rules in **Settings → Threads**.
They continue to run when your apps are closed. On web and desktop, choose an environment at the
top to change only its rules, or **All environments** to update connected environments together.
Mixed values show where the selected environments disagree. Mobile applies these
rules to connected environments that support shared settings. Offline environments
and older servers keep their previous values. Changing a rule does not reopen
already settled threads.

## Delete a thread

Choose **Delete** from a thread's menu. This can't be undone; to put a thread away and keep it,
archive it instead. Deleting removes the conversation, meaning its messages, reasoning, tool
output and diffs, along with its attachments, HTML pages, terminal history, checkpoints, provider
logs and subagent threads. What remains is a record of the thread's ids, dates, settings, branch
and worktree path, so links to it show it as deleted. Your other devices drop their saved copy
when they hear of the deletion, or when you next open the thread there.

A fork still shows the history of the thread it came from, so that history stays on the machine
until you delete the fork too. Threads deleted by earlier versions are removed a few minutes after
the environment updates. A database kept from a version before 0.1.0 holds its own copy until you
remove it; see [Reclaim database space](./background-service.md#reclaim-database-space).

The thread's folder or worktree stays, and so do the files the agent changed. To remove
worktrees with their threads, see [Storage cleanup](./project-settings.md#storage-cleanup).
Your agent's own session history, such as Codex's in `~/.codex` or Claude's in `~/.claude`,
is kept by the agent, not by Almagist, and deleting a thread doesn't touch it. Work delegated to a
[linked environment](./remote-access.md#link-another-environment) stays on that machine; delete its
thread there.

### Settle or archive

Settle is for work that is done for now. A settled thread stays in the sidebar's Settled
section and in search, and a message to it, from you, an agent, or a scheduled task, makes it
active again. Archive is for work you want out of the way. An archived thread leaves the
sidebar and search and shows only in **Settings → Archive**, where you can unarchive or
delete it. It refuses new messages, including ones from agents and scheduled tasks, until you
unarchive it. Removing a project deletes its threads either way.

A scheduled task that posts into one thread keeps running after you archive that thread, and
each run fails. Settle the thread instead, or move or pause the task in **Settings → Scheduled
tasks**.

## Link a pull request

The server finds the PR for each unsettled thread's saved branch, even when your
apps are closed. Settled threads keep their saved links. Update the server if
automatic branch links do not appear.

On web and desktop, right-click a pull request link in a thread and choose
**Link to thread** to select a different PR. Use **Unlink from thread** on the
same link to return to the branch PR, if one exists.
The linked pull request participates in automatic settlement.

## Find and reference work

The filter at the top of the thread list picks **All projects** or one or several projects.
**Changes** and **Projects** use the same list, and each section remembers its own choice. A thread you open that the filter hides still shows in the
list, marked **hidden**, until you move on; the filter stays as you set it. Projects does
the same for the file in front.

On web and desktop, open the command palette with `Cmd/Ctrl+K` twice to search threads
across connected environments by title, branch, pull request, or project.
Threads you open often or recently rank higher, and for three weeks the thread
you last picked for a query ranks higher when you type that query again.
Threads whose messages contain all your words appear below, under **In
messages**, and open at the matching message. Message search needs at least
one word of three or more letters, or two for Chinese, Japanese, and Korean.
Put a search in double quotes, such as `"missing position files"`, to find only
titles and messages that hold those words together, exactly as typed.
On mobile, the thread list search also lists message matches and opens them at
the matching message; on an iPad with a keyboard, `Cmd+K` opens the same
palette.

Use **Settings → Keybindings** to find or customize shortcuts for searching files
and copying a thread reference. A copied reference uses the thread's pull request
link when available, otherwise a link to the thread, which opens it from anywhere
you paste it and pastes into a composer as a thread chip (see
[sharing a thread](./prompt-links.md#share-a-thread)). To copy the thread even
when it has a PR, choose **Copy → Thread** from its context menu, or **Copy
thread** from its long-press menu on mobile.
**Thread ID** copies the bare ID for scripts and the `almagist` CLI. See
[keybindings](./keybindings.md) for custom configuration.

## Inspect agent work

**Limited** means the provider stopped on a usage or rate limit. The conversation
keeps the provider's explanation. Retry after the limit resets, or switch to
another provider instance.
Press **Resume** in an empty composer to continue a limited or interrupted turn
manually when the provider supports native continuation, or send a message to continue.
Do this when the provider reports no reset time, because nothing continues the turn on its own.
Queued messages stay saved while the limit blocks the thread. They run after
the continuation finishes. If the queue was held by a restart, resume it then.

When the provider reports a reset time, choose **Resume at reset** to schedule a
continuation. You can cancel it from the thread. Enable **Resume after
usage limits** in **Settings → Threads** to schedule limit stops by default.
The environment must be running when the reset arrives; it resumes overdue
continuations after a restart. Stopping the thread, sending a new message,
archiving, or settling it prevents a pending continuation from starting.

Choose **Snooze until reset** to hide the thread until its allowance returns.
Snooze and auto-resume are independent: snooze alone wakes the thread without
sending a message; enabling both wakes and continues it. **Wake now** cancels
the snooze. Enable **Snooze until limits reset** in thread behavior settings to
snooze limit stops by default. Providers without a reset time offer manual
retry and the normal snooze choices.

On web and desktop, use **Agents** to follow work delegated to subagents. Click
a subagent there or on its conversation card to open it in the right panel,
beside the thread you are in. See
[Open a thread beside the one you are in](#open-a-thread-beside-the-one-you-are-in).
On mobile, open a subagent from its conversation card or **Agents**. On iOS
layouts with an inspector, its thread opens beside the parent. Maximize it to
fill the screen; close the full-screen view to return to the parent and inspector.
Stop on a thread also stops the subagents it delegated to.
Before archiving the parent, wait for its delegated tasks to finish or cancel them.

Subagent threads started by the agent can't take messages; message the parent
thread instead. When such a subagent needs an approval or an answer, the parent
thread asks for it.

Expand a tool call in the conversation to see its full command and output.
Summaries shorten shell wrappers and can still describe the latest call after it
finishes; the call's own result shows its status.

On web and desktop, the thread details card lists the local servers that the
thread's terminals or its Claude agent started, with their ports. Not every one
serves a web page. A server the agent started stays listed after the agent's
turn ends.
Select a server to open it in the browser panel. **Stop** ends the server's job
and keeps the agent, the terminal, and Almagist running. Stop needs terminal
access to the environment and is not available on Windows.

To choose what the thread details card shows, right-click the card or open
**Settings → Appearance → Thread details**. Hidden rows keep their keyboard
shortcuts, such as Open in editor and project scripts. **Reset to default** brings
back the standard rows.

## See a thread's forks

On web and desktop, the **Lineage** tab in a thread's right panel, also opened by **Show lineage**
in thread details, draws the thread with its forks and merge-backs, left to right. Click one of
your thread's turns to scroll the chat to it, or another thread to open it in a chat tab. Hover a
turn to see what was asked, the start of the reply and what it changed. The turn you're reading in
the chat is marked as you scroll.

Stretches without forks or merge-backs fold into a count of turns: click the count to unfold it,
or use **Show every turn**. When the drawing is wider than the panel, the strip beside that button
shows all of it: click or drag there to move along. Each fork's label says whether it's running, waiting on you, idle or
merged back, and how many turns its parent has taken since it forked.

## Open a thread beside the one you are in

On web and desktop, a subagent, a side chat, and a
[thread on a linked machine](remote-access.md#read-a-linked-machines-threads)
all open the same way. Click one to open it as a tab in the right panel, so the
thread you are in stays in view. Hold ⌘ (Ctrl on Windows and Linux) while you
click, or middle-click, to open it in the main view instead. With the keyboard,
Enter and ⌘/Ctrl + Enter do the same. Right-click for **Open in side panel** and
**Open in main view**.

To make the main view the place a plain click opens them, set **Settings → Chat →
Open subagents and side chats in** to **Main view**. The modifier then opens
the side panel.

From a tab, **Open in main view** at the top of the tab, or in the tab's
right-click menu, moves it to the main view. The bottom of the view depends on
the thread: a side chat or a subagent you delegated has a composer, a subagent
the agent started is read-only, and a thread on a linked machine is read-only
with **Connect to interact**.

Other thread links open in the main view as before.

On mobile these threads open in the inspector on layouts that have one, where
Maximize fills the screen, and full screen everywhere else.

## Side chats

A side chat lets you ask a question about a thread without adding to it. It starts
with what the thread knows, and the thread keeps working while you ask.

On web and desktop, start a message with `/side` or `/btw`, then your question.
You can also choose **Side chat** from the **+** menu in the right panel. The side
chat opens as a tab there, with its own composer. Side chats do not show in the
sidebar. Find one again under **Side chats** in thread details, where it opens
[like a subagent does](#open-a-thread-beside-the-one-you-are-in).

A side chat works in the same folder as the thread and starts with the permissions,
model, and reasoning level shown in the thread's composer, including for its first
reply. Change them for an individual side chat in its composer. Later changes to the
parent do not change existing side chats.

To use what you learned, choose **Add to chat** at the top of the side chat, or type
`@` and a word from its title in the thread's composer. The thread's message gets a
link to the side chat, and the agent reads as much of it as it needs. This works
while the thread is busy, once you have sent a message in the side chat. An agent on
an external OpenCode server cannot read the link, so put the details in your message
instead.

Closing a side chat you never sent a message in deletes it. To delete one you used,
choose **Delete** at the top of the side chat. Deleting a thread also deletes its
side chats. Archiving a thread also archives its side chats and stops their work, and
unarchiving the thread brings them back.

On mobile, a thread lists its side chats above the composer. Tap one to open it and
answer its questions.

## Snooze until later

To change the choices in the snooze menu, open **Settings → Threads → Snooze options**.
Each option is a duration, such as 3 hours, or a time on a day, such as 9:00 PM
tomorrow. A weekday means the next one after today. Menus list the options soonest
first and hide a today option after its time passes. Saved with **All environments**
selected, the options apply to every connected environment, and the mobile app uses them too.

Choose **Snooze → Custom…** from a thread's menu to pick a date and time in your
local time zone, or a duration in minutes, hours, or days. Durations start when
you confirm; one day means 24 hours. On web and desktop, you can also snooze
several selected threads together. Choose **Wake thread** to bring a thread back early.

A snoozed thread keeps working and stays hidden until its wake time, even while
its agent wakes itself for background work. It comes back early for an approval,
a new question, a failed run, or a message or answer you send. You can snooze an existing
question and answer when the thread wakes; the question stays unanswered.
