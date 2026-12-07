import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useLocation, useRouter, type AnyRouter } from "@tanstack/react-router";

import { moveWorkspaceFocus, workspaceAreaProps } from "../lib/workspaceFocus";
import { isCommandPaletteOpen } from "../commandPaletteBus";
import { isElectron } from "../env";
import {
  releaseThreadUndoShortcut,
  threadUndoClaimsShortcut,
  undoLatestThreadAction,
} from "../hooks/showThreadUndoNotice";
import { getLocalStorageItem, removeLocalStorageItem } from "../hooks/useLocalStorage";
import {
  isRichTextBoldShortcut,
  isSidebarToggleShortcut,
  resolveShortcutCommand,
  shortcutLabelForCommand,
} from "../keybindings";
import { isEditableFocused } from "../lib/editableFocus";
import { isPreviewFocused } from "../lib/previewFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { selectActiveRightPanel, useRightPanelStore } from "../rightPanelStore";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { cn, isMacPlatform } from "../lib/utils";
import { primaryServerKeybindingsAtom } from "../state/server";
import { useEnvironmentIdentificationMode } from "../hooks/useSettings";
import { useMediaQuery } from "../hooks/useMediaQuery";
import {
  PanelAnimationSuppressionProvider,
  usePanelAnimationSettings,
  usePanelNavigationSuppression,
} from "../panelAnimations";
import { BackgroundThreadAnnouncer } from "./BackgroundThreadAnnouncer";
import { HistorySwipeNavigation } from "./HistorySwipeNavigation";
import ThreadSidebar from "./Sidebar";
import { AppIconRail } from "./sidebar/AppIconRail";
import {
  isAppModalPage,
  isIssuesPath,
  isPullRequestsPath,
  isRepositoriesPath,
  useSectionPathname,
} from "./sidebar/mainAppLocation";
import type { SidebarRouteReveal } from "./sidebar/routeReveal";
import { RepositorySidebar } from "./repositories/RepositorySidebar";
import { PullRequestsSidebar } from "./pullRequest/PullRequestsSidebar";
import { IssuesSidebar } from "./issue/IssuesSidebar";
import { KeyboardNavigation } from "../keyboardNav/KeyboardNavigation";
import { WhichKey } from "../whichKey/WhichKey";
import { tabHistorySlot } from "../whichKey/handles";
import { useSidebarStageBackdropVariant } from "./SidebarStageBackdrop";
import {
  clampThreadSidebarWidth,
  resolveInitialThreadSidebarWidth,
  resolveThreadSidebarMaximumWidth,
  THREAD_SIDEBAR_MIN_WIDTH,
  THREAD_MAIN_CONTENT_MIN_WIDTH,
  THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
} from "./threadSidebarWidth";
import {
  Sidebar,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useMobileSidebarSheetMounted,
  useSidebar,
  useSidebarVisibility,
} from "./ui/sidebar";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { navigateHistory } from "../navigationHistory";
import { registerCommands, registerMenuAction } from "../shortcuts/dispatcher";
import { resolveThreadRouteRef } from "../threadRoutes";
import { SharedTooltipTrigger } from "./ui/shared-tooltip";

const MACOS_TRAFFIC_LIGHTS_LEFT_INSET = "var(--desktop-window-controls-inset, 90px)";

/**
 * Astrolabe: the icon rail's width (`w-11`). On desktop everything beside it starts this far in,
 * so title-bar content measured from the window's left edge is measured from here instead.
 */
const ICON_RAIL_WIDTH_PX = 44;
/** The gap between a rail button (32px) and the rail's 1px right border, which centres it. */
const RAIL_BUTTON_INSET_PX = (ICON_RAIL_WIDTH_PX - 1 - 32) / 2;

const SIDEBAR_BESIDE_RAIL_CLASS = cn(
  "left-11 group-data-[side=left]:border-r-0",
  "after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-border",
);

function subscribeToViewportWidth(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function readViewportWidth(): number {
  return window.innerWidth;
}

// Cache the synchronous fullscreen IPC read until subscription.
let windowFullscreenSnapshot: boolean | null = null;

function macosDesktopBridge() {
  if (!isElectron || !isMacPlatform(navigator.platform)) return null;
  return window.desktopBridge ?? null;
}

function subscribeToWindowFullscreen(onChange: () => void): () => void {
  const bridge = macosDesktopBridge();
  if (
    typeof bridge?.getWindowFullscreenState !== "function" ||
    typeof bridge.onWindowFullscreenStateChange !== "function"
  ) {
    return () => {};
  }
  const unsubscribe = bridge.onWindowFullscreenStateChange((fullscreen) => {
    windowFullscreenSnapshot = fullscreen;
    onChange();
  });
  // The window may have changed state between the first render and this subscription.
  windowFullscreenSnapshot = bridge.getWindowFullscreenState();
  return () => {
    unsubscribe();
    windowFullscreenSnapshot = null;
  };
}

function readWindowFullscreen(): boolean {
  if (windowFullscreenSnapshot === null) {
    const getWindowFullscreenState = macosDesktopBridge()?.getWindowFullscreenState;
    windowFullscreenSnapshot =
      typeof getWindowFullscreenState === "function" ? getWindowFullscreenState() : false;
  }
  return windowFullscreenSnapshot;
}

function readInitialThreadSidebarWidth(): number {
  try {
    return resolveInitialThreadSidebarWidth(
      getLocalStorageItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY, Schema.Finite),
    );
  } catch (error) {
    console.error("Could not read persisted thread sidebar width.", error);
    return resolveInitialThreadSidebarWidth(null);
  }
}

function readUsagePageOpen(router: AnyRouter) {
  return router.state.location.pathname === "/usage";
}

function isKeybindingCaptureTarget(event: KeyboardEvent) {
  return event.target instanceof HTMLElement && event.target.closest("[data-keybinding-capture]");
}

function readRoutePanelsOpen(router: AnyRouter) {
  const routeThreadRef = resolveThreadRouteRef(router.state.matches.at(-1)?.params ?? {});
  if (!routeThreadRef) return { terminalOpen: false, previewOpen: false };
  return {
    terminalOpen: selectThreadTerminalUiState(
      useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
      routeThreadRef,
    ).terminalOpen,
    previewOpen:
      selectActiveRightPanel(useRightPanelStore.getState().byThreadKey, routeThreadRef) ===
      "preview",
  };
}

// Astrolabe: the focused pane's tab in front walks its own history.
function goInTabHistory(event: KeyboardEvent, direction: "back" | "forward") {
  const tabHistory = tabHistorySlot.get();
  if (!tabHistory) return false;
  if (!event.repeat) tabHistory.go(direction);
  return true;
}

export function registerNavigationHistoryCommands(router: AnyRouter): () => void {
  const disposers = [
    // The desktop sends a trackpad swipe as a menu action.
    registerMenuAction("navigation.back", () => navigateHistory("back")),
    registerMenuAction("navigation.forward", () => navigateHistory("forward")),
    registerCommands(
      {
        "navigation.back": (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!goInTabHistory(event, "back")) window.history.back();
        },
        "navigation.forward": (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!goInTabHistory(event, "forward")) window.history.forward();
        },
      },
      {
        when: (event) => !isKeybindingCaptureTarget(event),
        context: () => ({
          ...readRoutePanelsOpen(router),
          usagePageOpen: readUsagePageOpen(router),
        }),
      },
    ),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}

// Capture phase, so F6 also leaves widgets that swallow keys, such as the terminal.
function registerWorkspaceFocusCommands(router: AnyRouter): () => void {
  const move = (direction: 1 | -1) => (event: KeyboardEvent) => {
    if (event.isComposing) return false;
    // Inside a dialog the move is refused, but the key is still consumed.
    event.preventDefault();
    event.stopPropagation();
    moveWorkspaceFocus(direction);
  };
  const disposers = [
    registerCommands(
      { "workspace.focusNext": move(1), "workspace.focusPrevious": move(-1) },
      {
        capture: true,
        when: (event) => !isKeybindingCaptureTarget(event),
        context: () => readRoutePanelsOpen(router),
      },
    ),
    // A focused desktop browser forwards the keys; its renderer focus is stale.
    registerMenuAction("workspace.focusNext", () => moveWorkspaceFocus(1, "panel")),
    registerMenuAction("workspace.focusPrevious", () => moveWorkspaceFocus(-1, "panel")),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}

// Escape leaves the pull requests page when no scope (a selection, a dialog,
// a drag) claimed it, so it observes after every other scope.
function registerPullRequestsEscapeCommand(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (consumed || event.repeat || event.isComposing || event.key !== "Escape") return;
        if (router.state.location.pathname !== "/pull-requests") return;
        event.preventDefault();
        const activeElement = document.activeElement;
        if (activeElement instanceof HTMLElement) activeElement.blur();
        if (router.state.location.state.__TSR_index !== 0) {
          window.history.back();
          return;
        }
        void router.navigate({ to: "/" });
      },
    },
  );
}

const MODIFIER_KEYS = new Set(["Alt", "Control", "Meta", "Shift"]);

// A held key undoes once. Module state: undoing an archive navigates, and the
// hold must survive whatever that re-renders.
let heldUndoKey: string | null = null;

// Undoes the thread actions in the sidebar's notice. Settings and Usage own
// mod+z while open. Captured so mod+z reaches it before the composer's own
// undo handler consumes the key.
function registerThreadUndoCommands(
  router: AnyRouter,
  readSidebarVisible: () => boolean,
): () => void {
  // Astrolabe: the other sections' sidebars replace the thread sidebar and its notice.
  const threadSidebarShown = () => {
    const { pathname } = router.state.location;
    return (
      !isAppModalPage(pathname) &&
      !isRepositoriesPath(pathname) &&
      !isPullRequestsPath(pathname) &&
      !isIssuesPath(pathname)
    );
  };
  const unregister = registerCommands(
    {},
    {
      capture: true,
      when: threadSidebarShown,
      onKeyDown: (event) => {
        // Cancel a held key's repeats so they cannot fall through to the
        // editor's own undo, even after the last notice is gone.
        if (event.repeat) {
          if (event.code !== heldUndoKey) return false;
          event.preventDefault();
          event.stopPropagation();
          return true;
        }
        // A modifier tapped mid-hold leaves the held key repeating.
        if (!MODIFIER_KEYS.has(event.key)) heldUndoKey = null;
        const command = resolveShortcutCommand(
          event,
          appAtomRegistry.get(primaryServerKeybindingsAtom),
          {
            context: {
              terminalFocus: isTerminalFocused(),
              previewFocus: isPreviewFocused(),
              ...readRoutePanelsOpen(router),
              // A collapsed sidebar hides the notice, so text fields keep their own undo.
              editableFocus:
                isEditableFocused(event.target) &&
                !(readSidebarVisible() && threadUndoClaimsShortcut()),
              modelPickerOpen: isModelPickerOpen(),
            },
          },
        );
        if (command !== "thread.undo") {
          if (!MODIFIER_KEYS.has(event.key)) releaseThreadUndoShortcut();
          return false;
        }
        if (isCommandPaletteOpen() || isModelPickerOpen()) return false;
        if (!undoLatestThreadAction()) return false;
        heldUndoKey = event.code;
        event.preventDefault();
        event.stopPropagation();
        return true;
      },
    },
  );
  // Pastes from a menu, dictation and drops edit text without a keypress.
  const onInput = () => {
    if (threadSidebarShown()) releaseThreadUndoShortcut();
  };
  window.addEventListener("input", onInput, true);
  return () => {
    unregister();
    window.removeEventListener("input", onInput, true);
  };
}

/** Keyboard and menu commands that live as long as the app shell. */
function registerAppShellCommands(router: AnyRouter, shellElement: Element): () => void {
  // The provider mirrors the visibility it renders onto its wrapper, so the
  // committed state is readable when a key arrives.
  const readSidebarVisible = () =>
    shellElement.closest('[data-slot="sidebar-wrapper"]')?.getAttribute("data-sidebar-state") ===
    "expanded";
  const disposers = [
    registerThreadUndoCommands(router, readSidebarVisible),
    registerNavigationHistoryCommands(router),
    registerWorkspaceFocusCommands(router),
    registerPullRequestsEscapeCommand(router),
    registerMenuAction("open-settings", () => {
      if (!/^\/settings(\/|$)/.test(router.state.location.pathname))
        void router.navigate({ to: "/settings" });
    }),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}

function SidebarControl({ showSidebar }: { readonly showSidebar: boolean }) {
  const gt = useGT();
  const router = useRouter();
  const usagePageOpen = useLocation({ select: (location) => location.pathname === "/usage" });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const { toggleSidebar, isMobile } = useSidebar();
  const mobileSidebarSheetMounted = useMobileSidebarSheetMounted();
  const isSidebarVisible = useSidebarVisibility();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const stageBackdropVariant = useSidebarStageBackdropVariant(environmentIdentificationMode);
  const shortcutLabel = shortcutLabelForCommand(keybindings, "sidebar.toggle", {
    context: { usagePageOpen },
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window keydown listener that toggles the sidebar on its shortcut
  useEffect(() => {
    // A hidden sidebar would still save the toggle, so the shortcut does nothing without one.
    if (!showSidebar) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("[data-keybinding-capture]")
      ) {
        return;
      }
      if (
        isRichTextBoldShortcut(event, window.getSelection()) &&
        event.target instanceof HTMLElement &&
        event.target.closest('[data-composer-rich-text="true"]')
      ) {
        // The rich-text composer claims Mod+B only to bold selected text;
        // the toggle stays available everywhere else.
        return;
      }
      if (
        !isSidebarToggleShortcut(event, keybindings, {
          context: {
            terminalFocus: isTerminalFocused(),
            previewFocus: isPreviewFocused(),
            ...readRoutePanelsOpen(router),
            usagePageOpen,
          },
        })
      )
        return;

      event.preventDefault();
      event.stopPropagation();
      toggleSidebar();
    };

    window.addEventListener("keydown", onKeyDown, true);
    const unsubscribe = window.desktopBridge?.onMenuAction((action) => {
      if (action === "sidebar.toggle") toggleSidebar();
    });
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      unsubscribe?.();
    };
  }, [keybindings, router, showSidebar, toggleSidebar, usagePageOpen]);

  // The control lives as long as the shell, so it carries the shell's commands. Created
  // once so re-renders never re-register them.
  const [appShellCommandsRef] = useState(
    () => (node: HTMLDivElement | null) =>
      node === null ? undefined : registerAppShellCommands(router, node),
  );

  // Astrolabe: beside the icon rail the toggle is the rail's (`AppIconRail`), so this draws
  // nothing; it still carries the shell's commands.
  if (!isMobile) {
    return (
      <div
        ref={appShellCommandsRef}
        className="pointer-events-none fixed top-[var(--workspace-controls-top)] left-[calc(2.75rem+var(--workspace-titlebar-content-left))] z-50 flex h-[var(--workspace-topbar-height)] items-center"
        data-sidebar-control=""
      />
    );
  }

  return (
    <div
      ref={appShellCommandsRef}
      className={cn(
        "pointer-events-none fixed left-[var(--workspace-controls-left)] top-[var(--workspace-controls-top)] z-50 ml-px flex h-[var(--workspace-topbar-height)] items-center",
        mobileSidebarSheetMounted && "hidden",
      )}
      data-sidebar-control=""
    >
      {showSidebar ? (
        <SharedTooltipTrigger
          render={
            <SidebarTrigger
              variant={isSidebarVisible && stageBackdropVariant ? "media-navigation" : "ghost"}
              className={cn(
                "pointer-events-auto",
                isSidebarVisible && stageBackdropVariant && "relative top-auto translate-y-0",
              )}
              aria-label={gt("Toggle main sidebar")}
            />
          }
          label={
            shortcutLabel
              ? gt("Toggle main sidebar ({shortcut})", { shortcut: shortcutLabel })
              : gt("Toggle main sidebar")
          }
          side="bottom"
        />
      ) : null}
    </div>
  );
}

export function AppSidebarLayout({
  children,
  showSidebar = true,
}: {
  children: ReactNode;
  showSidebar?: boolean;
}) {
  const gt = useGT();
  const sidebarArea = workspaceAreaProps("sidebar", 0, gt("Agents"));
  const [sidebarRouteReveal] = useState<SidebarRouteReveal>(() => ({
    observedKey: null,
    pendingKey: null,
  }));
  const { active: panelAnimationsActive, durationMs: panelAnimationDurationMs } =
    usePanelAnimationSettings();
  const pathname = useLocation({ select: (location) => location.pathname });
  const panelAnimationsSuppressed = usePanelNavigationSuppression(pathname);
  const routePanelAnimationsActive = panelAnimationsActive && !panelAnimationsSuppressed;
  // Astrolabe: the section beside the threads (Projects, Changes, Issues), with its own
  // sidebar. Under Settings or Usage, the page the modal opened over.
  const sectionPathname = useSectionPathname();
  const isOnRepositories = isRepositoriesPath(sectionPathname);
  const isOnPullRequests = isPullRequestsPath(sectionPathname);
  const isOnIssues = isIssuesPath(sectionPathname);
  const isMacosDesktop = isElectron && isMacPlatform(navigator.platform);
  const hasIconRail = !useMediaQuery("max-md") && showSidebar;
  const [sidebarWidth, setSidebarWidth] = useState(readInitialThreadSidebarWidth);
  // A clamped drag may not change width, so viewport changes need a separate subscription.
  const viewportWidth = useSyncExternalStore(subscribeToViewportWidth, readViewportWidth);
  // Astrolabe: the icon rail takes its width from the room the sidebar and the main area share.
  const sidebarMaximumWidth = resolveThreadSidebarMaximumWidth(
    viewportWidth - (hasIconRail ? ICON_RAIL_WIDTH_PX : 0),
    THREAD_SIDEBAR_MIN_WIDTH,
  );
  const resetSidebarWidth = () => {
    try {
      removeLocalStorageItem(THREAD_SIDEBAR_WIDTH_STORAGE_KEY);
    } catch (error) {
      console.error("Could not clear persisted thread sidebar width.", error);
    }
    setSidebarWidth(resolveInitialThreadSidebarWidth(null));
  };
  const isWindowFullscreen = useSyncExternalStore(
    subscribeToWindowFullscreen,
    readWindowFullscreen,
  );
  const windowControlsInsetStyle = (
    isMacosDesktop && !isWindowFullscreen
      ? {
          "--workspace-controls-left": MACOS_TRAFFIC_LIGHTS_LEFT_INSET,
          // Astrolabe: the rail's sidebar toggle sits just after the window's buttons.
          "--rail-toggle-left": MACOS_TRAFFIC_LIGHTS_LEFT_INSET,
        }
      : {}
  ) as CSSProperties;
  const sidebarProviderStyle = {
    "--sidebar-width": `${clampThreadSidebarWidth(sidebarWidth, THREAD_SIDEBAR_MIN_WIDTH, sidebarMaximumWidth)}px`,
    "--panel-animation-duration": `${panelAnimationDurationMs}ms`,
    ...(hasIconRail
      ? {
          // Astrolabe: the sidebar toggle sits as far past the rail's edge as the rail's buttons
          // sit inside it (in the macOS desktop app, past the window's buttons instead), and
          // title-bar content clears it.
          "--rail-toggle-left": `${ICON_RAIL_WIDTH_PX + RAIL_BUTTON_INSET_PX}px`,
          "--workspace-titlebar-content-left": `max(0.5rem, calc(var(--rail-toggle-left) + 2.25rem - ${ICON_RAIL_WIDTH_PX}px))`,
          // Collapsed, the sidebar's three 28px header buttons follow the toggle (`AppIconRail`), 2px
          // in, so its icon sits as far from theirs as theirs sit apart.
          "--collapsed-titlebar-actions-width": "calc(3 * 1.75rem - 0.125rem)",
        }
      : {}),
    ...windowControlsInsetStyle,
  } as CSSProperties;

  return (
    <PanelAnimationSuppressionProvider value={panelAnimationsSuppressed}>
      <SidebarProvider
        className="h-dvh! min-h-0!"
        data-panel-animations={routePanelAnimationsActive ? "true" : "false"}
        storageKey="chat_thread_sidebar_open"
        style={sidebarProviderStyle}
      >
        {isElectron ? (
          // The window's one drag rectangle, first in the DOM so every titlebar control's
          // no-drag lands after it (see `.drag-region` in index.css).
          <div
            aria-hidden
            data-titlebar-drag-surface=""
            className="pointer-events-none fixed inset-x-0 top-0 h-(--workspace-topbar-height) [-webkit-app-region:drag]"
          />
        ) : null}
        {showSidebar ? (
          <>
            {/* The icon rail's room in the layout; the sidebar opens beside it. */}
            {hasIconRail ? <div aria-hidden className="w-11 shrink-0" /> : null}
            <Sidebar
              side="left"
              collapsible="offcanvas"
              data-app-sidebar=""
              {...sidebarArea}
              role="navigation"
              aria-label={
                isOnRepositories
                  ? gt("Projects")
                  : isOnPullRequests
                    ? gt("Changes")
                    : isOnIssues
                      ? gt("Issues")
                      : gt("Agents")
              }
              resizable={{
                collapseOnResize: true,
                maxWidth: sidebarMaximumWidth,
                minWidth: THREAD_SIDEBAR_MIN_WIDTH,
                shouldAcceptWidth: ({ currentWidth, nextWidth, wrapper }) =>
                  nextWidth <= currentWidth ||
                  wrapper.clientWidth - (hasIconRail ? ICON_RAIL_WIDTH_PX : 0) - nextWidth >=
                    THREAD_MAIN_CONTENT_MIN_WIDTH,
                storageKey: THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
                onResize: setSidebarWidth,
              }}
              style={windowControlsInsetStyle}
              // Astrolabe: beside the icon rail, its edge drawn the window's full height while it is
              // open, through the title bar, as Obsidian's is; collapsed, the rail covers it.
              {...(hasIconRail ? { className: SIDEBAR_BESIDE_RAIL_CLASS } : {})}
            >
              {isOnRepositories ? (
                <RepositorySidebar />
              ) : isOnPullRequests ? (
                <PullRequestsSidebar />
              ) : isOnIssues ? (
                <IssuesSidebar />
              ) : (
                <ThreadSidebar routeReveal={sidebarRouteReveal} />
              )}
              <SidebarRail
                onDoubleClick={resetSidebarWidth}
                // Astrolabe: its hover line lies over the sidebar's edge line, which is drawn inside
                // the sidebar, rather than beside it.
                {...(hasIconRail ? { className: "after:-translate-x-full" } : {})}
              />
            </Sidebar>
          </>
        ) : null}
        {children}
        {showSidebar ? <AppIconRail /> : null}
        <BackgroundThreadAnnouncer />
        <SidebarControl showSidebar={showSidebar} />
        {/* Astrolabe: the keyboard menu (mod+k, and Space as a leader key), and moving focus
            between the sidebar and the panes, and through the sidebar's list. */}
        <WhichKey />
        <KeyboardNavigation />
        {isElectron ? <HistorySwipeNavigation /> : null}
      </SidebarProvider>
    </PanelAnimationSuppressionProvider>
  );
}
