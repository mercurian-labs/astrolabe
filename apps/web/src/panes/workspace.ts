import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId, ScopedThreadRef } from "@t3tools/contracts";
import { useSyncExternalStore } from "react";

import { issueTabKey } from "~/components/issue/issueTabs";
import { pullRequestTargetOfKey } from "~/components/pullRequest/pullRequestTabs";
import {
  parseRepositoryTabKey,
  repositoryTabKey,
  type RepositoryCheckout,
} from "~/components/repositories/repositoryTabs";
import {
  pullRequestSurfaceId,
  selectThreadRightPanelState,
  useRightPanelStore,
  type RightPanelSurface,
} from "~/rightPanelStore";
import {
  chatSurfaceKey,
  chatTabKey,
  chatTerminalKey,
  isSectionTabKey,
  parseChatSurfaceKey,
  parseChatTabKey,
  parseChatTerminalKey,
} from "~/sectionTabs/sectionTabs";
import { repositoryFileReveal } from "~/components/repositories/repositoryFileReveal";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "~/terminalUiStateStore";
import { subscribeTerminalFocusWaiting, waitingTerminalFocus } from "~/lib/terminalFocus";
import { type ClosedPlace, setClosedViewPlaces, useClosedViewStore } from "~/closedViewStore";
import {
  dropHistoryTarget,
  historyTarget,
  keepHistories,
  parseHistories,
  replaceInHistory,
  stepHistory,
  type HistoryDirection,
  type TabHistories,
} from "~/tabNavigation.logic";
import { jumpHistory, jumpSpot } from "./jumpHistory";
import {
  activateTab,
  allTabs,
  closeTab,
  focusedPane,
  focusPane,
  isEmptyTab,
  openBeside,
  openTab,
  placeTabs,
  putInPlace,
  replaceTab,
  startingArrangement,
  surfaceKey,
  type Arrangement,
} from "./arrangement";
import {
  linkedArrangement,
  linkTab,
  hideLinkedTab,
  linkedTabsOf,
  openLinked,
  showLinkedTabs,
  settleLinks,
  unlinkTab,
  type LinkContext,
  type LinkedArrangement,
  type LinkedTab,
} from "./linkedTabs";
import { chatBridgeOf, handFocusToComposer } from "./chatBridge";
import { clientLayoutBehavior, type LayoutBehavior } from "./layoutBehavior";
import { useMaximizedPaneStore } from "./maximize";
import type { PanelProps } from "./panesController";
import { openNear, sidePaneOf } from "./placement";
import type { PaneArrangementSnapshot, PaneArrangementStore } from "./panesHost";
import {
  arrangementStorageKey,
  isStarting,
  joinBeside,
  joinLayouts,
  parseArrangement,
  parseLinkedArrangement,
  type StorageLike,
} from "./persistence";
import {
  activeSurfaceFor,
  followRecord,
  hostPaneId,
  type PanelRecord,
  type SurfaceKeys,
} from "./surfaceMirror";
import { findLeaf, leafWithTab, leaves, type Side } from "./tree";
import { hasUnsavedEdits } from "./unsavedEdits";

/**
 * Astrolabe: the one set of panes every section shares (chats, files, documents, a thread's
 * surfaces), kept on the device outside React so sidebars, links and routes can open tabs into
 * it. Tabs link to owners (`linkedTabs.ts`); the chat in front's surfaces mirror T3 Code's
 * right-panel record for its thread, as one thread's right panel once did (`surfaceMirror.ts`).
 */
export const WORKSPACE_LAYOUT_KEY = "workspace";
export const WORKSPACE_STORAGE_KEY = "astrolabe:workspace:v1";
const HISTORY_STORAGE_KEY = "astrolabe:workspace-tab-history:v1";
const PERSIST_DELAY_MS = 150;
/** How long a pane's New tab menu waits for the surface it asked for to arrive. */
const TARGET_WINDOW_MS = 10_000;

/** What the sections kept before they shared one set of panes, brought in once and dropped. */
const OLD_CHAT_TABS_KEY = "t3code:chat-tabs:v1";
const OLD_SECTIONS = [
  { panes: "astrolabe:repository-panes:v1", history: "astrolabe:repository-tab-history:v1" },
  { panes: "astrolabe:wiki-panes:v1", history: "astrolabe:wiki-tab-history:v1" },
] as const;
const OLD_PREFIXES = ["t3code:right-panel-panes:v1:"];
/** Changes' panes and their tab history, which joined the shared panes later. */
const OLD_CHANGES = {
  panes: arrangementStorageKey("pull-requests"),
  history: "astrolabe:pull-request-tab-history:v1",
} as const;
const OLD_KEYS = ["astrolabe:group-panel-runs:v1"];

export interface WorkspaceSnapshot extends PaneArrangementSnapshot {
  readonly linked: LinkedArrangement;
}

/** The tabs the shared panes keep across a reload. */
const isWorkspaceKey = (key: string) =>
  isEmptyTab(key) ||
  isSectionTabKey(key) ||
  pullRequestTargetOfKey(key) !== null ||
  parseChatSurfaceKey(key) !== null ||
  parseChatTerminalKey(key) !== null;

/**
 * Whether a tab can show something else in its place and step back to it. A chat can: one it
 * replaced waits in its history with its linked tabs set aside (`chatsSetAside`). A thread's
 * surface never can, so it is never left without its chat.
 */
export const navigatesInPlace = (key: string) =>
  parseChatSurfaceKey(key) === null && parseChatTerminalKey(key) === null;

/** The chats an open tab can step back or forward to: their linked tabs wait aside for them. */
function chatsSetAside(histories: TabHistories, arrangement: Arrangement): ReadonlySet<string> {
  const open = new Set(allTabs(arrangement));
  const aside = new Set<string>();
  for (const [key, { back, forward }] of Object.entries(histories)) {
    if (!open.has(key)) continue;
    for (const entry of [...back, ...forward]) {
      if (parseChatTabKey(entry) !== null && !open.has(entry)) aside.add(entry);
    }
  }
  return aside;
}

/** Results (a search, problems, places), logs and runs are read, not browsed past: never shown over. */
const keepsPlace = (key: string) => {
  const kind = parseRepositoryTabKey(key)?.kind;
  return (
    kind === "search" ||
    kind === "problems" ||
    kind === "locations" ||
    kind === "language-server-logs" ||
    kind === "run"
  );
};

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readJson(storage: StorageLike | null, key: string): unknown {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

interface LoadedWorkspace {
  readonly linked: LinkedArrangement;
  readonly histories: TabHistories;
  /** Brought in from what the sections kept before, which storage no longer holds. */
  readonly migrated: boolean;
}

/**
 * The shared panes as the device last left them, Changes' own panes joined beside them once
 * (`joinBeside`), with what each of their tabs showed before.
 */
function loadWorkspace(storage: StorageLike | null): LoadedWorkspace {
  const changes = parseArrangement(readJson(storage, OLD_CHANGES.panes), isWorkspaceKey);
  const changesHistory = readJson(storage, OLD_CHANGES.history);
  const loaded = loadShared(storage);
  if (changes === null && changesHistory === null) return loaded;
  try {
    storage?.removeItem(OLD_CHANGES.panes);
    storage?.removeItem(OLD_CHANGES.history);
  } catch {
    // Blocked storage keeps the old keys; the panes take them in again next time.
  }
  const base = loaded.linked.arrangement;
  const arrangement = changes === null ? base : joinBeside(base, changes, isWorkspaceKey);
  const stored = isRecordObject(changesHistory) ? changesHistory.histories : null;
  return {
    linked: { ...loaded.linked, arrangement },
    histories: keepHistories(
      { ...parseHistories(stored), ...loaded.histories },
      allTabs(arrangement),
    ),
    migrated: true,
  };
}

/**
 * The shared panes as the device last left them; on first opening, the chat tabs and each
 * section's panes as they were left, joined (`joinLayouts`). Thread right panels start fresh.
 */
function loadShared(storage: StorageLike | null): LoadedWorkspace {
  const stored = readJson(storage, WORKSPACE_STORAGE_KEY);
  if (stored !== null) {
    const linked = parseLinkedArrangement(stored, isWorkspaceKey);
    const histories = parseHistories(readJson(storage, HISTORY_STORAGE_KEY));
    if (linked) {
      return {
        linked,
        histories: keepHistories(histories, allTabs(linked.arrangement)),
        migrated: false,
      };
    }
  }
  const chatState = readJson(storage, OLD_CHAT_TABS_KEY);
  const chat = isRecordObject(chatState) && isRecordObject(chatState.state) ? chatState.state : {};
  const toChatKey = (key: unknown) => {
    const ref = typeof key === "string" ? parseScopedThreadKey(key) : null;
    return ref ? chatTabKey(ref) : null;
  };
  const chats = (Array.isArray(chat.keys) ? chat.keys : []).flatMap((key) => toChatKey(key) ?? []);
  const sections = OLD_SECTIONS.flatMap(({ panes }) => {
    const arrangement = parseArrangement(readJson(storage, panes), isWorkspaceKey);
    return arrangement ? [arrangement] : [];
  });
  const joined = joinLayouts(chats, toChatKey(chat.active), sections, isWorkspaceKey);
  const arrangement = joined ?? startingArrangement();
  const chatHistories = parseHistories(chat.histories);
  const histories: Record<string, { back: string[]; forward: string[] }> = {};
  for (const [key, history] of Object.entries(chatHistories)) {
    const tab = toChatKey(key);
    if (tab === null) continue;
    histories[tab] = {
      back: history.back.flatMap((entry) => toChatKey(entry) ?? []),
      forward: history.forward.flatMap((entry) => toChatKey(entry) ?? []),
    };
  }
  for (const { history } of OLD_SECTIONS) {
    Object.assign(histories, parseHistories(readJson(storage, history)));
  }
  dropOldLayouts(storage);
  return {
    linked: linkedArrangement(arrangement),
    histories: keepHistories(histories, allTabs(arrangement)),
    migrated: joined !== null,
  };
}

function dropOldLayouts(storage: StorageLike | null) {
  try {
    const keys = [
      OLD_CHAT_TABS_KEY,
      ...OLD_KEYS,
      ...OLD_SECTIONS.flatMap((s) => [s.panes, s.history]),
    ];
    for (const key of keys) storage?.removeItem(key);
    if (storage && "length" in storage && "key" in storage) {
      const all = storage as Storage;
      const doomed: string[] = [];
      for (let index = 0; index < all.length; index += 1) {
        const key = all.key(index);
        if (key && OLD_PREFIXES.some((prefix) => key.startsWith(prefix))) doomed.push(key);
      }
      for (const key of doomed) storage.removeItem(key);
    }
  } catch {
    // Blocked storage keeps the old keys; they are only read once.
  }
}

const standsAlone = (key: string) => parseChatTerminalKey(key) !== null;

function terminalRecordOf(ref: ScopedThreadRef) {
  const state = useTerminalUiStateStore.getState();
  return selectThreadTerminalUiState(state.terminalUiStateByThreadKey, ref);
}

function recordOf(ref: ScopedThreadRef): PanelRecord {
  const state = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
  return {
    isOpen: state.isOpen,
    activeSurfaceId: state.activeSurfaceId,
    surfaceIds: state.surfaces.map((surface) => surface.id),
  };
}

function sameRecord(a: PanelRecord | null, b: PanelRecord) {
  return (
    a !== null &&
    a.isOpen === b.isOpen &&
    a.activeSurfaceId === b.activeSurfaceId &&
    a.surfaceIds.length === b.surfaceIds.length &&
    a.surfaceIds.every((id, index) => b.surfaceIds[index] === id)
  );
}

/** One of a chat's surfaces, as its thread's record holds it now. */
export function surfaceOfKey(key: string): RightPanelSurface | null {
  const parsed = parseChatSurfaceKey(key);
  const ref = parsed ? parseChatTabKey(parsed.chatKey) : null;
  if (!parsed || !ref) return null;
  return (
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref).surfaces.find(
      (surface) => surface.id === parsed.surfaceId,
    ) ?? null
  );
}

/** The checkout a thread's surfaces read: its working tree's branch, or its repository's own. */
export interface ThreadCheckout {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly checkout: RepositoryCheckout;
}

/**
 * The tab a thread's surface becomes on its own: a file of its checkout, the checkout's
 * uncommitted changes for its diff, or its pull request or issue named in full. Null for a surface that
 * means nothing without its thread (a terminal, a browser, the Graph).
 */
export function standaloneKeyOf(surface: RightPanelSurface, checkout: ThreadCheckout) {
  switch (surface.kind) {
    case "file":
      return surface.attachment === undefined
        ? repositoryTabKey({ kind: "file", ...checkout, path: surface.relativePath })
        : null;
    case "diff":
      return repositoryTabKey({ kind: "diff", ...checkout, source: "working-tree" });
    case "pull-request":
      return surface.host === undefined
        ? null
        : surfaceKey(
            pullRequestSurfaceId({
              environmentId: checkout.environmentId,
              projectId: surface.projectId,
              host: surface.host,
              repository: surface.repository,
              number: surface.number,
            }),
          );
    case "issue":
      return issueTabKey({
        ...surface,
        environmentId: surface.environmentId ?? checkout.environmentId,
      });
    default:
      return null;
  }
}

/** How the chat `front`'s record's surfaces are named among the shared panes' tabs. */
function surfaceKeysOf(
  front: string,
  state: LinkedArrangement,
  behavior: LayoutBehavior,
): SurfaceKeys {
  const ownerPane = leafWithTab(state.arrangement.root, front)?.id ?? null;
  const { sidePanePlacement, newTabPosition } = behavior.read();
  const asTab = sidePanePlacement === "new-tab";
  return {
    key: (id) => chatSurfaceKey(front, id),
    id: (key) => {
      const parsed = parseChatSurfaceKey(key);
      return parsed?.chatKey === front ? parsed.surfaceId : null;
    },
    linked: (key) => state.owners[key] === front && !standsAlone(key),
    splitFrom: asTab ? null : ownerPane,
    home: asTab ? ownerPane : null,
    ...(asTab ? { position: newTabPosition } : {}),
  };
}

function storage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createWorkspace(
  storageOf: () => StorageLike | null = storage,
  behavior: LayoutBehavior = clientLayoutBehavior,
) {
  let state: LinkedArrangement | null = null;
  let histories: TabHistories = {};
  // The chats a tab can step back or forward to, as the change being applied leaves them.
  let setAside: ReadonlySet<string> = new Set();
  let snapshot: WorkspaceSnapshot | null = null;
  let pending: ReturnType<typeof setTimeout> | null = null;
  // The front chat's record as last mirrored, and whose it is.
  let record: PanelRecord | null = null;
  let recordOwner: string | null = null;
  let writing = false;
  let target: { paneId: string; until: number; replacing: string | null } | null = null;
  let revealed: { readonly terminalId: string } | null = null;
  // A pane maximized over the terminal just asked for gives way, or nothing would seem to happen.
  let uncover = false;
  // The chat whose terminal just hid, which gets focus back once the change is applied.
  let handFocusTo: string | null = null;
  let groups: ReadonlyMap<string, ReadonlySet<string>> = new Map();
  let panel: PanelProps | null = null;
  let panelSnapshot: PanelProps | null = null;
  const listeners = new Set<() => void>();
  const panelListeners = new Set<() => void>();

  const refOf = (chatKey: string | null) => (chatKey === null ? null : parseChatTabKey(chatKey));
  const context: LinkContext = {
    isOwner: (key) => parseChatTabKey(key) !== null,
    shows: (owner, front) => owner === front || groups.get(owner)?.has(front) === true,
    open: (front) => {
      const ref = refOf(front);
      return ref !== null && recordOf(ref).isOpen;
    },
    setAside: (owner) => setAside.has(owner),
    arriving: (front) => {
      const ref = refOf(front);
      return ref === null ? [] : recordOf(ref).surfaceIds.map((id) => chatSurfaceKey(front, id));
    },
    standsAlone,
    joinsOwner: (key) => {
      const { terminalPlacement, sidePanePlacement } = behavior.read();
      return (standsAlone(key) ? terminalPlacement : sidePanePlacement) === "new-tab";
    },
    placementUnknown: () => !behavior.known(),
    newTabIndex: (pane) =>
      behavior.read().newTabPosition === "end"
        ? pane.tabs.length
        : pane.tabs.indexOf(pane.active) + 1,
  };

  const current = (): LinkedArrangement => {
    if (state === null) {
      const loaded = loadWorkspace(storageOf());
      histories = loaded.histories;
      setAside = chatsSetAside(histories, loaded.linked.arrangement);
      state = settleLinks(loaded.linked, context);
      record = null;
      recordOwner = null;
      state = mirror(mirrorTerminal(state), false);
      handFocusTo = null;
      // What came in from the old keys, gone now, is kept even if nothing changes before leaving.
      if (loaded.migrated) pending ??= setTimeout(flush, PERSIST_DELAY_MS);
    }
    return state;
  };

  const flush = () => {
    if (pending) clearTimeout(pending);
    pending = null;
    if (!state) return;
    const store = storageOf();
    try {
      const { arrangement, owners, parked, front } = state;
      if (isStarting(arrangement) && Object.keys(parked).length === 0) {
        store?.removeItem(WORKSPACE_STORAGE_KEY);
      } else {
        store?.setItem(
          WORKSPACE_STORAGE_KEY,
          JSON.stringify({ ...arrangement, owners, parked, front }),
        );
      }
      if (Object.keys(histories).length === 0) store?.removeItem(HISTORY_STORAGE_KEY);
      else store?.setItem(HISTORY_STORAGE_KEY, JSON.stringify(histories));
    } catch {
      // Storage full or blocked: the panes still work until the page goes away.
    }
  };

  /**
   * The terminal tab follows T3 Code's terminal record as the surfaces follow the panel's, so
   * everything that opens or closes the terminal (a shortcut, a script, a sidebar reveal) moves the
   * tab. It shows while the record is open, and is set aside otherwise, its sessions running. With
   * no terminals left it closes for good. Hiding it hands focus back to the chat.
   */
  function mirrorTerminal(start: LinkedArrangement): LinkedArrangement {
    const next = forgetEndedTerminals(start);
    const front = next.front;
    const ref = refOf(front);
    if (front === null || ref === null) return next;
    const key = chatTerminalKey(front);
    const terminals = terminalRecordOf(ref);
    const standing = leafWithTab(next.arrangement.root, key);
    const place = next.parked[key];
    let out = next;
    if (!terminals.terminalOpen) {
      if (terminals.terminalIds.length === 0) {
        if (!standing && !place) return next;
        out = unlinkTab(next, key);
        if (standing) out = { ...out, arrangement: closeTab(out.arrangement, key) };
      } else {
        if (!standing && (!place || place.hidden)) return next;
        out = hideLinkedTab(next, key, front, standsAlone);
      }
      if (standing) {
        // Hiding it hands focus to the chat; its last shell ending takes focus only from itself.
        const shown = focusedPane(next.arrangement);
        const handsFocus =
          terminals.terminalIds.length > 0 || (shown.id === standing.id && shown.active === key);
        out = { ...out, arrangement: activateTab(out.arrangement, front, handsFocus) };
        if (handsFocus) handFocusTo = front;
      }
      return settleLinks(out, context);
    }
    const asked = place ? place.hidden === true : !standing;
    if (place) {
      if (place.hidden) {
        out = showLinkedTabs(next, [key]);
        const shown = out.parked[key];
        if (shown) out = { ...out, parked: { ...out.parked, [key]: { ...shown, active: true } } };
      }
    } else if (!standing) {
      out = {
        ...linkTab(next, key, front),
        parked: {
          ...next.parked,
          [key]: { pane: "", index: Number.MAX_SAFE_INTEGER, active: true },
        },
      };
    }
    if (out !== next) out = settleLinks(out, context);
    if (asked) out = { ...out, arrangement: activateTab(out.arrangement, key, false) };
    // Asked for by name, it comes to the front once; a request that cannot land yet (no grant)
    // does not hold focus here.
    const waiting = waitingTerminalFocus(ref);
    if (
      waiting === null ||
      waiting === revealed ||
      !terminals.terminalIds.includes(waiting.terminalId)
    ) {
      return out;
    }
    revealed = waiting;
    uncover = true;
    return { ...out, arrangement: activateTab(out.arrangement, key) };
  }

  /** A terminal waiting aside for a closed chat goes once its thread has none left. */
  function forgetEndedTerminals(linked: LinkedArrangement): LinkedArrangement {
    let out = linked;
    for (const key of Object.keys(linked.parked)) {
      const chat = parseChatTerminalKey(key);
      const ref = refOf(chat);
      if (ref === null || chat === linked.front) continue;
      if (terminalRecordOf(ref).terminalIds.length === 0) out = unlinkTab(out, key);
    }
    return out;
  }

  /**
   * Brings the front chat's surfaces in line with its thread's record, and gives an open panel
   * with nothing in it an empty tab of its own, as T3 Code's empty panel shows its launcher.
   * `closing`: the user just closed the chat's last linked tab, so its panel closes instead.
   */
  function mirror(next: LinkedArrangement, closing: boolean): LinkedArrangement {
    if (!behavior.known()) return next;
    const front = next.front;
    const ref = refOf(front);
    if (front === null || ref === null) {
      record = null;
      recordOwner = null;
      return next;
    }
    const now = recordOf(ref);
    const previous = recordOwner === front ? record : null;
    record = now;
    recordOwner = front;
    if (!now.isOpen || closing) return next;
    const asked = target && target.until > Date.now() ? target.paneId : null;
    const keys = surfaceKeysOf(front, next, behavior);
    const showing = now.surfaceIds.filter((id) => !next.parked[keys.key(id)]?.hidden);
    const followed = followRecord(
      next.arrangement,
      previous,
      { ...now, surfaceIds: showing },
      asked,
      keys,
    );
    if (followed.consumedTarget) target = null;
    let out: LinkedArrangement = { ...next, arrangement: followed.arrangement };
    for (const id of showing) {
      const key = keys.key(id);
      if (leafWithTab(out.arrangement.root, key) && out.owners[key] !== front) {
        out = linkTab(out, key, front);
      }
    }
    if (!allTabs(out.arrangement).some((key) => out.owners[key] === front && !standsAlone(key))) {
      const hidden = hiddenTabsOf(out, front);
      if (hidden.length === 0) {
        const { arrangement } = out;
        const key = `empty/${arrangement.seq}`;
        out = openLinked(
          { ...out, arrangement: { ...arrangement, seq: arrangement.seq + 1 } },
          key,
          { context },
        );
      } else if (!previous?.isOpen) {
        // A panel opening with every tab hidden shows them, not an empty tab. One whose last
        // showing tab just went closes instead (`apply`).
        out = showLinkedTabs(out, hidden);
      }
    }
    const settled = settleLinks(out, context);
    return settled.arrangement === next.arrangement && settled.owners === next.owners
      ? next
      : settled;
  }

  /** The linked tabs of `owner` hidden on their own. */
  const hiddenTabsOf = (linked: LinkedArrangement, owner: string) =>
    Object.keys(linked.parked).filter(
      (key) => linked.parked[key]?.hidden && linked.owners[key] === owner && !standsAlone(key),
    );

  /** Brings the record's active surface in line with the panes, if it says otherwise. */
  const writeRecord = () => {
    const front = state?.front ?? null;
    const ref = refOf(front);
    if (!state || front === null || !ref || !record?.isOpen) return;
    const wanted = activeSurfaceFor(
      state.arrangement,
      record,
      surfaceKeysOf(front, state, behavior),
    );
    if (wanted === null || wanted === record.activeSurfaceId) return;
    const surface = surfaceOfKey(chatSurfaceKey(front, wanted));
    if (!surface) return;
    writing = true;
    try {
      if (panel) panel.onActivate(surface);
      else useRightPanelStore.getState().activateSurface(ref, surface.id);
    } finally {
      writing = false;
    }
    record = recordOf(ref);
  };

  /** The snapshot as the state stands; whether it changed. Pure enough for render to call. */
  const takeSnapshot = (): boolean => {
    const linked = current();
    const front = linked.front;
    const host =
      front !== null && record !== null && recordOwner === front
        ? hostPaneId(linked.arrangement, record, surfaceKeysOf(front, linked, behavior))
        : null;
    if (snapshot && snapshot.linked === linked && snapshot.hostPaneId === host) return false;
    snapshot = { arrangement: linked.arrangement, hostPaneId: host, linked };
    return true;
  };

  const publish = () => {
    if (!takeSnapshot()) return;
    for (const listener of listeners) listener();
  };

  // Astrolabe: where tabs that left the panes stood, newest last, so a reopened one can go back.
  const leftPlaces = new Map<string, ClosedPlace>();
  const noteLeft = (before: Arrangement, after: Arrangement) => {
    const remaining = new Set(allTabs(after));
    for (const leaf of leaves(before.root)) {
      leaf.tabs.forEach((key, index) => {
        if (remaining.has(key)) return;
        // A neighbour that stayed tells the same pane from a later one given its id.
        const beside = leaf.tabs.find((other) => other !== key && remaining.has(other));
        leftPlaces.delete(key);
        leftPlaces.set(key, { paneId: leaf.id, index, ...(beside ? { beside } : {}) });
      });
    }
    for (const key of [...leftPlaces.keys()].slice(0, Math.max(0, leftPlaces.size - 40))) {
      leftPlaces.delete(key);
    }
  };
  /** Where `key` stands, or stood when it last left the panes. */
  const placeOf = (key: string): ClosedPlace | null => {
    const leaf = leafWithTab(current().arrangement.root, key);
    return leaf
      ? { paneId: leaf.id, index: leaf.tabs.indexOf(key) }
      : (leftPlaces.get(key) ?? null);
  };

  /** Applies a change, the links and the front chat's record following; `history` too. */
  const apply = (
    change: (linked: LinkedArrangement) => LinkedArrangement,
    history?: (before: TabHistories) => TabHistories,
  ) => {
    const before = current();
    const changed = change(before);
    const proposed = history ? history(histories) : histories;
    const aside = chatsSetAside(proposed, changed.arrangement);
    if (aside.size !== setAside.size || [...aside].some((key) => !setAside.has(key)))
      setAside = aside;
    let next = mirrorTerminal(settleLinks(changed, context));
    // The front chat's last linked tab closed by hand: its panel closes rather than refill.
    const front = next.front;
    const ownedIn = (linked: LinkedArrangement) =>
      front !== null &&
      allTabs(linked.arrangement).some((key) => linked.owners[key] === front && !standsAlone(key));
    const closing = front !== null && front === before.front && ownedIn(before) && !ownedIn(next);
    next = mirror(next, closing);
    // The last tab showing went with others hidden on their own: nothing is left to show.
    const emptied =
      !closing &&
      front !== null &&
      record?.isOpen === true &&
      !ownedIn(next) &&
      hiddenTabsOf(next, front).length > 0;
    const nextHistories = keepHistories(proposed, allTabs(next.arrangement));
    if (next !== before || nextHistories !== histories) {
      if (next.arrangement !== before.arrangement) noteLeft(before.arrangement, next.arrangement);
      state = next;
      histories = nextHistories;
      pending ??= setTimeout(flush, PERSIST_DELAY_MS);
    }
    writeRecord();
    publish();
    const ref = refOf(front);
    if ((closing || emptied) && ref) useRightPanelStore.getState().close(ref);
    if (uncover) {
      uncover = false;
      const terminalPane =
        front === null ? null : leafWithTab(next.arrangement.root, chatTerminalKey(front));
      const { maximized, restore } = useMaximizedPaneStore.getState();
      if (maximized?.layoutKey === WORKSPACE_LAYOUT_KEY && maximized.paneId !== terminalPane?.id) {
        restore();
      }
    }
    if (handFocusTo !== null) {
      const chat = handFocusTo;
      handFocusTo = null;
      handFocusToComposer(chat);
    }
  };

  const update = (change: (arrangement: Arrangement) => Arrangement) =>
    apply((linked) => {
      const arrangement = change(linked.arrangement);
      return arrangement === linked.arrangement ? linked : { ...linked, arrangement };
    });

  const updateWithHistory = (
    change: (arrangement: Arrangement) => Arrangement,
    history?: (before: TabHistories) => TabHistories,
  ) =>
    apply((linked) => {
      const arrangement = change(linked.arrangement);
      return arrangement === linked.arrangement ? linked : { ...linked, arrangement };
    }, history);

  /** Takes in a change T3 Code made to the front chat's record. */
  const takeRecord = () => {
    const front = current().front;
    const ref = refOf(front);
    if (!ref || front === null) return;
    const now = recordOf(ref);
    if (recordOwner === front && sameRecord(record, now)) return;
    if (writing) {
      record = now;
      return;
    }
    // T3 Code closes a panel whose last surface closes; one still holding other linked tabs
    // (a document, an empty tab) stays open for them, so closing one tab never hides the rest.
    const lastSurfaceClosed =
      recordOwner === front &&
      record?.isOpen === true &&
      record.surfaceIds.length > 0 &&
      !now.isOpen &&
      now.surfaceIds.length === 0;
    if (lastSurfaceClosed && holdsOtherLinkedTabs(current(), front)) {
      useRightPanelStore.getState().show(ref);
      return;
    }
    const previous = recordOwner === front ? record : null;
    const surfaceKeyOf = (id: string) => chatSurfaceKey(front, id);
    const gone = (previous?.surfaceIds ?? []).filter((id) => !now.surfaceIds.includes(id));
    // A tab set aside is not in the panes for the record to take out of them.
    const closed = gone.map(surfaceKeyOf).filter((key) => key in current().parked);
    // Asked for by name, a hidden surface comes back; a neighbour taking over a closed one doesn't.
    const asked =
      previous && gone.length === 0 && now.activeSurfaceId !== previous.activeSurfaceId
        ? now.activeSurfaceId
        : null;
    apply((linked) =>
      arriveAtTarget(
        showLinkedTabs(
          closed.reduce(unlinkTab, linked),
          asked === null ? [] : [surfaceKeyOf(asked)],
        ),
      ),
    );
  };

  /**
   * The surface a pane's launcher asked for, arriving in the front chat's record: in place of the
   * New tab it was picked in, else in that pane. Placed before the links settle, which would put
   * it after the chat's other linked tabs.
   */
  const arriveAtTarget = (linked: LinkedArrangement): LinkedArrangement => {
    const { front, arrangement } = linked;
    const ref = refOf(front);
    if (!target || target.until <= Date.now() || front === null || ref === null) return linked;
    const key = recordOf(ref)
      .surfaceIds.map((id) => chatSurfaceKey(front, id))
      .find((each) => !leafWithTab(arrangement.root, each) && !(each in linked.parked));
    if (key === undefined) return linked;
    const { paneId, replacing } = target;
    target = null;
    const placed =
      replacing !== null && leafWithTab(arrangement.root, replacing)?.id === paneId
        ? putInPlace(arrangement, replacing, key)
        : findLeaf(arrangement.root, paneId)
          ? openTab(arrangement, key, paneId)
          : null;
    return placed === null ? linked : linkTab({ ...linked, arrangement: placed }, key, front);
  };

  const holdsOtherLinkedTabs = (linked: LinkedArrangement, front: string | null) =>
    front !== null &&
    allTabs(linked.arrangement).some((key) => {
      const owner = linked.owners[key];
      return (
        owner !== undefined &&
        context.shows(owner, front) &&
        parseChatSurfaceKey(key)?.chatKey !== front &&
        !standsAlone(key)
      );
    });

  const store: PaneArrangementStore & {
    flush(): void;
    getSnapshot(): WorkspaceSnapshot | null;
  } = {
    update,
    getSnapshot: () => {
      takeSnapshot();
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    flush,
  };

  /** Shows `key`: in front where it is open, else in `paneId` (the focused pane), or beside it. */
  /** `beside` divides the pane as asked; `near` leaves it to the placement rule (`openNear`). */
  const open = (key: string, placement: "tab" | "beside" | "near" = "tab", paneId?: string) =>
    update((arrangement) => {
      if (leafWithTab(arrangement.root, key) && placement === "tab") {
        return activateTab(arrangement, key);
      }
      const target = paneId ?? arrangement.focused;
      if (placement === "near") return openNear(arrangement, key, target);
      return placement === "beside"
        ? openBeside(arrangement, key, target, "right")
        : openTab(arrangement, key, target);
    });

  /** Opens tabs dragged from a sidebar where they land, `front` in front (see `placeTabs`). */
  const place = (
    keys: readonly string[],
    front: string,
    paneId: string,
    drop: { readonly side: Side | null; readonly index: number },
  ) => update((arrangement) => placeTabs(arrangement, keys, paneId, drop, front));

  /**
   * Shows `key` as a sidebar row's click does: in the focused pane's tab in front (or `paneId`'s,
   * which takes focus), which remembers what it showed. One open already comes to the front; a
   * chat in front sends it beside the chat; an empty tab, results, or one with unsaved edits makes
   * way for a new tab, and a linked tab is left to its owner.
   */
  const show = (key: string, paneId?: string) => {
    const linked = current();
    const { arrangement } = linked;
    const pane =
      (paneId === undefined ? undefined : findLeaf(arrangement.root, paneId)) ??
      focusedPane(arrangement);
    const active = pane.active;
    // Astrolabe: a chat in front stays in view. What its pane's click would show goes to the pane
    // beside it, else divides the pane while there is room (Panes › Where does an opened tab go?).
    if (
      paneId === undefined &&
      parseChatTabKey(active) !== null &&
      !leafWithTab(arrangement.root, key)
    ) {
      const side = sidePaneOf(arrangement, pane.id);
      if (side) show(key, side.id);
      else open(key, "near", pane.id);
      return;
    }
    const keep =
      leafWithTab(arrangement.root, key) !== undefined ||
      isEmptyTab(active) ||
      hasUnsavedEdits(active) ||
      keepsPlace(active) ||
      parseChatTabKey(active) !== null ||
      active in linked.owners;
    if (keep) {
      open(key, "tab", pane.id);
      return;
    }
    updateWithHistory(
      (before) => focusPane(replaceTab(before, active, key), pane.id),
      (tabHistories) => replaceInHistory(tabHistories, active, key),
    );
  };

  /**
   * Steps the tab `key` back or forward through what it showed: by default the focused pane's tab
   * in front, as the keyboard's history does, and the tab whose header was used otherwise.
   */
  const step = (direction: HistoryDirection, key?: string) => {
    const { arrangement } = current();
    const active = key ?? focusedPane(arrangement).active;
    const pane = leafWithTab(arrangement.root, active);
    if (!pane || !navigatesInPlace(active)) return;
    const jump = jumpHistory.take(direction, jumpSpot(active));
    if (jump) {
      update((before) =>
        leafWithTab(before.root, jump.tabKey)
          ? activateTab(before, jump.tabKey)
          : openTab(before, jump.tabKey, pane.id),
      );
      if (jump.line !== undefined) {
        repositoryFileReveal.request(jump.tabKey, jump.line, jump.column);
      }
      return;
    }
    let tabHistories = histories;
    let goTo = historyTarget(tabHistories, active, direction);
    // Entries gone from between can leave the tab's own key nearest, which leads nowhere.
    while (goTo !== null && (goTo === active || !isWorkspaceKey(goTo))) {
      tabHistories = dropHistoryTarget(tabHistories, active, direction);
      goTo = historyTarget(tabHistories, active, direction);
    }
    const pruned = tabHistories;
    if (
      goTo === null ||
      hasUnsavedEdits(active) ||
      keepsPlace(active) ||
      leafWithTab(arrangement.root, goTo)
    ) {
      const to = goTo;
      updateWithHistory(
        (before) =>
          to === null
            ? before
            : leafWithTab(before.root, to)
              ? activateTab(before, to)
              : openTab(before, to, pane.id),
        () => pruned,
      );
      return;
    }
    const stepped = stepHistory(pruned, active, direction);
    if (!stepped) return;
    const to = goTo;
    updateWithHistory(
      (before) => replaceTab(before, active, to),
      () => stepped.histories,
    );
  };

  /** Whether the tab `key` (the focused pane's tab in front by default) has anything that way. */
  const canStep = (direction: HistoryDirection, key?: string) => {
    // Reads the panes first: the first read loads the histories with them.
    const { arrangement } = current();
    const active = key ?? focusedPane(arrangement).active;
    return (
      navigatesInPlace(active) &&
      (jumpHistory.can(direction, active) || historyTarget(histories, active, direction) !== null)
    );
  };

  const close = (key: string) =>
    apply((linked) => {
      // Set aside first: its chat's pane may close with it, and its place is measured from there.
      const terminal = parseChatTabKey(key) === null ? null : chatTerminalKey(key);
      const aside =
        terminal !== null && leafWithTab(linked.arrangement.root, terminal)
          ? hideLinkedTab(linked, terminal, key, standsAlone)
          : linked;
      const left = unlinkTab(aside, key);
      return { ...left, arrangement: closeTab(left.arrangement, key) };
    });

  /** Puts `key` in the New tab `blank`'s place, where it shows instead (`putInPlace`). */
  const fill = (blank: string, key: string) =>
    update((arrangement) => putInPlace(arrangement, blank, key));

  /**
   * Opens a thread's surface as its own tab: `next`, its standalone counterpart, takes its place
   * unlinked, and the thread's record lets the surface go, so it never comes back beside the chat.
   */
  const openOnItsOwn = (key: string, next: string) => {
    const parsed = parseChatSurfaceKey(key);
    const ref = refOf(parsed?.chatKey ?? null);
    if (!parsed || !ref || !leafWithTab(current().arrangement.root, key)) return;
    const keepOpen = holdsOtherLinkedTabs(current(), parsed.chatKey);
    writing = true;
    try {
      const panels = useRightPanelStore.getState();
      panels.closeSurface(ref, parsed.surfaceId);
      // T3 Code closes a panel with its last surface; one still holding linked tabs stays open.
      if (keepOpen && !recordOf(ref).isOpen) panels.show(ref);
    } finally {
      writing = false;
    }
    apply((linked) => ({ ...linked, arrangement: putInPlace(linked.arrangement, key, next) }));
  };

  /** The pane chats open in: the front chat's, else the focused pane. */
  const chatPaneId = (arrangement: Arrangement, front: string | null) => {
    const fronts = leaves(arrangement.root);
    return (
      (front === null ? undefined : leafWithTab(arrangement.root, front)) ??
      (parseChatTabKey(focusedPane(arrangement).active) !== null
        ? focusedPane(arrangement)
        : undefined) ??
      fronts.find((leaf) => parseChatTabKey(leaf.active) !== null) ??
      focusedPane(arrangement)
    ).id;
  };

  /**
   * Shows the chat `key`: where open it comes forward; else it fills a focused New tab, or takes
   * the chat in front's place, which joins that tab's history with its linked tabs set aside
   * (`chatsSetAside`). `newTab`, or no chat open, puts it in a new tab instead.
   */
  const openChat = (key: string, { newTab = false }: { readonly newTab?: boolean } = {}) => {
    const linked = current();
    if (focusedChatOf(linked) === key) return;
    const { arrangement, front } = linked;
    if (leafWithTab(arrangement.root, key)) {
      update((before) => activateTab(before, key));
      return;
    }
    const blank = focusedPane(arrangement).active;
    if (isEmptyTab(blank) && !(blank in linked.owners)) {
      fill(blank, key);
      return;
    }
    if (newTab || front === null || !leafWithTab(arrangement.root, front)) {
      update((before) => openTab(before, key, chatPaneId(before, front)));
      return;
    }
    updateWithHistory(
      (before) => activateTab(replaceTab(before, front, key), key),
      (tabHistories) => replaceInHistory(tabHistories, front, key),
    );
  };

  /**
   * Brings the chat `key` back in front of its own linked tab covering it (a terminal or diff the
   * settings put in its pane), as clicking its thread in the sidebar asks. Anything else stays.
   */
  const revealChat = (key: string) => {
    const linked = current();
    const pane = leafWithTab(linked.arrangement.root, key);
    if (focusedChatOf(linked) !== key || !pane) return;
    // A pane maximized over it, as its own terminal's, gives the room back.
    const { maximized, restore } = useMaximizedPaneStore.getState();
    if (maximized?.layoutKey === WORKSPACE_LAYOUT_KEY && maximized.paneId !== pane.id) restore();
    if (pane.active !== key) update((arrangement) => activateTab(arrangement, key));
  };

  /** Opens chats as tabs after the chat in front, which stays in front. */
  const openChatsBesideFront = (keys: readonly string[]) =>
    apply((linked) => {
      const { arrangement, front } = linked;
      const paneId = chatPaneId(arrangement, front);
      const pane = findLeaf(arrangement.root, paneId);
      if (!pane) return linked;
      const index = pane.tabs.indexOf(pane.active) + 1;
      const fresh = keys.filter((key) => !leafWithTab(arrangement.root, key));
      if (fresh.length === 0) return linked;
      const placed = placeTabs(arrangement, fresh, paneId, { side: null, index }, pane.active);
      return { ...linked, arrangement: placed };
    });

  /**
   * Opens `key` linked to `owner` (the chat in front by default) beside it, in front where it is
   * open already. The owner's panel opens with it.
   */
  const openLinkedTab = (key: string, owner?: string) => {
    const linked = current();
    const by = owner ?? linked.front;
    if (by === null) {
      open(key, "near");
      return;
    }
    const ref = refOf(linked.front);
    if (ref && !recordOf(ref).isOpen) useRightPanelStore.getState().show(ref);
    apply((before) => {
      const opened = leafWithTab(before.arrangement.root, key)
        ? { ...before, arrangement: activateTab(before.arrangement, key, false) }
        : openLinked(before, key, { context });
      return by === before.front ? opened : linkTab(unlinkTab(opened, key), key, by);
    });
  };

  const unlink = (key: string) => apply((before) => unlinkTab(before, key));

  /**
   * Opens a New tab linked to the chat `owner`, its chat coming to the front: in front among its
   * linked tabs, the hidden ones back first; with none, the empty one its panel opens with. A
   * thread with no linked tabs showing or to bring back opens what Settings says it opens on.
   */
  const newLinkedTab = (owner: string) => {
    const ref = refOf(owner);
    if (ref === null) return;
    const before = new Set(allTabs(current().arrangement));
    update((arrangement) => activateTab(arrangement, owner));
    const terminalShows = leafWithTab(current().arrangement.root, chatTerminalKey(owner));
    if (!terminalShows && sidePaneEmpty(owner) && chatBridgeOf(owner)?.openSidePane()) return;
    if (!recordOf(ref).isOpen) useRightPanelStore.getState().show(ref);
    apply((linked) => {
      const { arrangement } = linked;
      const opened = allTabs(arrangement).find(
        (key) => isEmptyTab(key) && linked.owners[key] === owner && !before.has(key),
      );
      if (opened !== undefined) {
        return { ...linked, arrangement: activateTab(arrangement, opened, false) };
      }
      const empty = `empty/${arrangement.seq}`;
      return openLinked(
        { ...linked, arrangement: { ...arrangement, seq: arrangement.seq + 1 } },
        empty,
        { context },
      );
    });
  };

  /**
   * Shows or hides one of the chat `owner`'s linked tabs. With its panel closed none show, so the
   * one picked shows alone. Hiding the last one showing is its panel's to do: the filter calls its toggle.
   */
  const setLinkedTabShown = (owner: string, key: string, shown: boolean) => {
    const ref = refOf(owner);
    if (ref === null) return;
    if (standsAlone(key)) {
      useTerminalUiStateStore.getState().setTerminalOpen(ref, shown);
      return;
    }
    if (!shown) {
      if (isEmptyTab(key)) close(key);
      else apply((linked) => hideLinkedTab(linked, key, owner));
      return;
    }
    const panelOpen = recordOf(ref).isOpen;
    const others = linkedTabsOf(current(), owner, context).filter(
      (tab) => tab.key !== key && !standsAlone(tab.key),
    );
    apply((linked) =>
      showLinkedTabs(
        panelOpen
          ? linked
          : others.reduce((each, tab) => hideLinkedTab(each, tab.key, owner), linked),
        [key],
      ),
    );
    if (!panelOpen) useRightPanelStore.getState().show(ref);
    update((arrangement) => activateTab(arrangement, key, false));
  };

  /** Shows every linked tab of the chat `owner`, the ones hidden on their own too. */
  const showAllLinkedTabs = (owner: string) => {
    const ref = refOf(owner);
    if (ref === null) return;
    const inPanel = linkedTabsOf(current(), owner, context).some((tab) => !standsAlone(tab.key));
    apply((linked) => showLinkedTabs(linked, hiddenTabsOf(linked, owner)));
    if (current().parked[chatTerminalKey(owner)]?.hidden) {
      useTerminalUiStateStore.getState().setTerminalOpen(ref, true);
    }
    // With only the terminal to show there is no panel to open, just an empty tab in it.
    if (inPanel) useRightPanelStore.getState().show(ref);
  };

  /** Whether the chat `owner` has no side tabs, standing or set aside; its terminal is apart. */
  const sidePaneEmpty = (owner: string) =>
    linkedTabsOf(current(), owner, context).every((tab) => standsAlone(tab.key));

  /**
   * The chat whose terminal stands in the focused pane behind a tab of no chat's, which mod+j can
   * bring forward though no chat has focus. Null otherwise.
   */
  const terminalBehindFocusedTab = () => {
    const linked = current();
    const pane = focusedPane(linked.arrangement);
    if (linked.owners[pane.active] !== undefined || parseChatTabKey(pane.active) !== null) {
      return null;
    }
    const front = linked.front;
    return front !== null && pane.tabs.includes(chatTerminalKey(front)) ? front : null;
  };

  /** Whether the chat's terminal can be seen: in front of its pane, under no maximized pane. */
  const terminalOnScreen = (chatKey: string) => {
    const key = chatTerminalKey(chatKey);
    const pane = leafWithTab(current().arrangement.root, key);
    if (pane?.active !== key) return false;
    const { maximized } = useMaximizedPaneStore.getState();
    return maximized?.layoutKey !== WORKSPACE_LAYOUT_KEY || maximized.paneId === pane.id;
  };

  /**
   * Brings the chat's terminal into view when it stands where it cannot be seen, its pane taking
   * focus. False when it needs no bringing: it shows already, or stands nowhere to bring forward.
   */
  const revealTerminal = (chatKey: string) => {
    const key = chatTerminalKey(chatKey);
    if (terminalOnScreen(chatKey) || !leafWithTab(current().arrangement.root, key)) return false;
    uncover = true;
    update((arrangement) => activateTab(arrangement, key));
    return true;
  };

  /**
   * Sets a chat's terminal tab aside, its sessions running and its output kept, and remembers it
   * for `view.reopenClosed`. Ending them is the linked tabs filter's trash (`endChatTerminals`).
   */
  const closeTerminalTab = (key: string) => {
    const ref = refOf(parseChatTerminalKey(key));
    if (ref === null) return;
    useClosedViewStore.getState().remember({ kind: "terminal-tab", threadRef: ref });
    useTerminalUiStateStore.getState().setTerminalOpen(ref, false);
  };

  /**
   * The chat in front, when `key` is one of its linked tabs on screen that minimizing can set
   * aside for its menu to bring back. An empty New tab holds nothing to bring back: it closes.
   */
  const minimizerOf = (key: string): string | null => {
    const { front, owners } = current();
    if (!(key in owners) || isEmptyTab(key) || front === null || refOf(front) === null) return null;
    const listed = linkedTabsOf(current(), front, context).some(
      (tab) => tab.key === key && tab.shown,
    );
    return listed ? front : null;
  };

  /**
   * Minimizes the linked tab `key`: it leaves the panes and stays in its chat's linked tabs menu.
   * The last one showing goes with its chat's panel, as the menu's untick does. False for a tab
   * that is not one, which closes instead.
   */
  const minimizeLinkedTab = (key: string): boolean => {
    const owner = minimizerOf(key);
    if (owner === null) return false;
    const showing = linkedTabsOf(current(), owner, context).filter(
      (tab) => tab.shown && !standsAlone(tab.key),
    );
    const hidePanel = panel?.onHide;
    if (!standsAlone(key) && showing.length === 1 && hidePanel) hidePanel();
    else setLinkedTabShown(owner, key, false);
    return true;
  };

  return {
    store,
    /** The arrangement as it stands. */
    arrangement: () => current().arrangement,
    linked: current,
    /** The chats a tab can step back or forward to, out of sight. */
    setAside: () => setAside,
    open,
    place,
    show,
    step,
    canStep,
    close,
    fill,
    openOnItsOwn,
    update,
    updateWithHistory,
    openChat,
    openChatsBesideFront,
    placeOf,
    revealChat,
    openLinked: openLinkedTab,
    unlink,
    newLinkedTab,
    setLinkedTabShown,
    showAllLinkedTabs,
    closeTerminalTab,
    sidePaneEmpty,
    terminalBehindFocusedTab,
    terminalOnScreen,
    revealTerminal,
    minimizeLinkedTab,
    /** Whether `key` is a linked tab that minimizes rather than closes (`minimizeLinkedTab`). */
    minimizes: (key: string) => minimizerOf(key) !== null,
    /** The chat `owner`'s linked tabs, as its filter lists them. */
    linkedTabsOf: (owner: string): LinkedTab[] => linkedTabsOf(current(), owner, context),
    /** The thread of the chat in front, whose surfaces the panes show. */
    frontRef: () => refOf(current().front),
    /**
     * The next surface the front chat's record gains within a few seconds opens in this pane, in
     * place of the New tab `replacing` when it was picked there.
     */
    targetPane(paneId: string, replacing: string | null = null) {
      target = { paneId, until: Date.now() + TARGET_WINDOW_MS, replacing };
    },
    /** The change groups' threads, by group tab key, whose linked tabs show beside them. */
    setGroups(next: ReadonlyMap<string, ReadonlySet<string>>) {
      const same =
        next.size === groups.size &&
        [...next].every(([key, members]) => {
          const before = groups.get(key);
          return before?.size === members.size && [...members].every((m) => before.has(m));
        });
      groups = next;
      if (!same && state !== null) apply((linked) => linked);
    },
    /**
     * Follows T3 Code's changes to the front chat's records and the layout settings until the
     * returned function is called, first taking in any made since the panes loaded.
     */
    follow() {
      takeRecord();
      const settle = () => apply((linked) => linked);
      settle();
      const stops = [
        useRightPanelStore.subscribe(takeRecord),
        useTerminalUiStateStore.subscribe(settle),
        behavior.subscribe(settle),
        subscribeTerminalFocusWaiting(settle),
      ];
      return () => {
        for (const stop of stops) stop();
      };
    },
    /** What the front chat's ChatView last gave its right panel; null before it renders. */
    getPanel: () => panel,
    /**
     * Takes the front chat's ChatView's latest panel props. Handlers are read from them when used;
     * the panes re-render only when something they draw from changed.
     */
    setPanel(next: PanelProps) {
      const before = panel;
      panel = next;
      if (before && samePanelDrawing(before, next)) return;
      panelSnapshot = next;
      for (const listener of panelListeners) listener();
    },
    /** Lets go of panel props from a ChatView no longer in front. */
    clearPanel(from: PanelProps) {
      if (panel !== from) return;
      panel = null;
      panelSnapshot = null;
      for (const listener of panelListeners) listener();
    },
    getPanelSnapshot: () => panelSnapshot,
    subscribePanel(listener: () => void) {
      panelListeners.add(listener);
      return () => {
        panelListeners.delete(listener);
      };
    },
  };
}

function samePanelDrawing(before: PanelProps, next: PanelProps) {
  return (
    before.open === next.open &&
    before.environmentId === next.environmentId &&
    before.previewSessions === next.previewSessions &&
    before.desktopByTabId === next.desktopByTabId &&
    before.terminalLabelsById === next.terminalLabelsById &&
    before.pullRequestStatusSeeds === next.pullRequestStatusSeeds &&
    before.browserAvailable === next.browserAvailable &&
    before.terminalAvailable === next.terminalAvailable &&
    before.diffAvailable === next.diffAvailable &&
    before.filesAvailable === next.filesAvailable &&
    before.pullRequestAvailable === next.pullRequestAvailable &&
    before.deviceAvailable === next.deviceAvailable &&
    before.graphAvailable === next.graphAvailable &&
    before.lineageAvailable === next.lineageAvailable &&
    before.sideChatAvailable === next.sideChatAvailable &&
    before.sideChatDisabledReason === next.sideChatDisabledReason &&
    (before.onAddSideChat === undefined) === (next.onAddSideChat === undefined)
  );
}

export type Workspace = ReturnType<typeof createWorkspace>;

/**
 * The chat whose thread the Agents sidebar selects: the focused tab when it is a chat, or the
 * chat it is linked to (one of that thread's surfaces); null for anything else in focus.
 */
export function focusedChatOf(linked: LinkedArrangement): string | null {
  const key = focusedPane(linked.arrangement).active;
  if (parseChatTabKey(key) !== null) return key;
  const owner = linked.owners[key];
  return owner !== undefined && parseChatTabKey(owner) !== null ? owner : null;
}

/** The device's shared panes. */
export const workspace = createWorkspace();

setClosedViewPlaces((view) => {
  const chat = chatTabKey(view.threadRef);
  if (view.kind === "chat-tab") return workspace.placeOf(chat);
  if (view.kind === "terminal-tab") return workspace.placeOf(chatTerminalKey(chat));
  if (view.kind === "panel-tab") return workspace.placeOf(chatSurfaceKey(chat, view.surface.id));
  return null;
});

/**
 * Whether the chat tab `owner` is the focused pane's tab in front, so its ChatView may move focus
 * on its own. Null is a ChatView outside the shared panes, which always may.
 */
export function isFocusedChatTab(owner: string | null): boolean {
  return owner === null || focusedPane(workspace.arrangement()).active === owner;
}

/** Whether the focused pane shows the chat tab `owner`'s terminal tab. */
export function isTerminalTabFocused(owner: string | null): boolean {
  if (owner === null) return false;
  return focusedPane(workspace.arrangement()).active === chatTerminalKey(owner);
}

/** Whether the chat tab `owner`'s ChatView answers `terminal.toggle`. */
export function takesTerminalToggle(owner: string | null): boolean {
  return takesPanelShortcut(owner) || workspace.terminalBehindFocusedTab() === owner;
}

/**
 * Whether the chat tab `owner`'s ChatView answers the keys for its right panel and linked tabs:
 * only as the focused chat (`focusedChatOf`), so two chats on screen never both answer. Null is
 * a ChatView outside the shared panes, which always does.
 */
export function takesPanelShortcut(owner: string | null): boolean {
  return owner === null || focusedChatOf(workspace.linked()) === owner;
}

// The hooks read the panes from outside their factory, so the React Compiler never lifts their
// callbacks away from the panes they read.

export function useWorkspaceSnapshot(): WorkspaceSnapshot | null {
  return useSyncExternalStore(workspace.store.subscribe, workspace.store.getSnapshot);
}

/** The pane showing the front chat's live surface, if one does. */
export function useWorkspaceHostPaneId(): string | null {
  return useSyncExternalStore(
    workspace.store.subscribe,
    () => workspace.store.getSnapshot()?.hostPaneId ?? null,
  );
}

/** The pane holding the tab `key`, if one does. */
export function useTabPaneId(key: string | null): string | null {
  return useSyncExternalStore(workspace.store.subscribe, () =>
    key === null ? null : (leafWithTab(workspace.arrangement().root, key)?.id ?? null),
  );
}

/** `owner`'s surface tabs in front of their panes, each of which renders live. */
export function useLiveSurfaceKeys(owner: string | null): readonly string[] {
  // Joined, as a new array each read would never settle; pane resizes change no keys.
  const keys = useSyncExternalStore(workspace.store.subscribe, () =>
    leaves(workspace.arrangement().root)
      .map((leaf) => leaf.active)
      .filter((key) => owner !== null && parseChatSurfaceKey(key)?.chatKey === owner)
      .join("\n"),
  );
  return keys === "" ? [] : keys.split("\n");
}

export function useWorkspaceArrangement(): Arrangement {
  return useSyncExternalStore(workspace.store.subscribe, workspace.arrangement);
}

/** Every open tab's key, in pane order. */
export function useWorkspaceOpenKeys(): readonly string[] {
  return allTabs(useWorkspaceArrangement());
}

/** The key of the focused pane's tab in front. */
export function useWorkspaceFocusedKey(): string {
  return useSyncExternalStore(
    workspace.store.subscribe,
    () => focusedPane(workspace.arrangement()).active,
  );
}

/** Whether the panes hold nothing yet: one pane with one empty tab. */
export function useWorkspaceStarting(): boolean {
  return useSyncExternalStore(workspace.store.subscribe, () => isStarting(workspace.arrangement()));
}

/** The tabs set aside, by key. */
export function useWorkspaceParkedKeys(): readonly string[] {
  const parked = useSyncExternalStore(workspace.store.subscribe, () => workspace.linked().parked);
  return Object.keys(parked);
}

/** The chats an open tab can step back or forward to, out of sight. */
export function useWorkspaceSetAsideChats(): ReadonlySet<string> {
  return useSyncExternalStore(workspace.store.subscribe, () => {
    workspace.linked();
    return workspace.setAside();
  });
}

/** The chat in front, whose linked tabs show. */
export function useWorkspaceFront(): string | null {
  return useSyncExternalStore(workspace.store.subscribe, () => workspace.linked().front);
}

/** The owner a tab is linked to, if any. */
export function useTabOwner(key: string): string | null {
  return useSyncExternalStore(
    workspace.store.subscribe,
    () => workspace.linked().owners[key] ?? null,
  );
}

/**
 * Whether the tab `key` (the focused pane's tab in front when omitted) has anything back (or
 * forward) to show.
 */
const subscribeToHistory = (listener: () => void) => {
  const stopPanes = workspace.store.subscribe(listener);
  const stopJumps = jumpHistory.subscribe(listener);
  return () => {
    stopPanes();
    stopJumps();
  };
};

export function useWorkspaceTabHistory(key?: string) {
  const canGoBack = useSyncExternalStore(subscribeToHistory, () => workspace.canStep("back", key));
  const canGoForward = useSyncExternalStore(subscribeToHistory, () =>
    workspace.canStep("forward", key),
  );
  return { canGoBack, canGoForward };
}
