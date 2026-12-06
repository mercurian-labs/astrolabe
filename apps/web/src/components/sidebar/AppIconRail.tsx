import { useGT } from "gt-react";
import { useAtomValue } from "@effect/atom-react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
  ChartNoAxesColumnIcon,
  FolderIcon,
  MessagesSquare,
  PanelLeftCloseIcon,
  PanelLeftIcon,
  SettingsIcon,
  WorkflowIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import { isElectron } from "~/env";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { useIssuesSupported, usePullRequestsSupported } from "~/state/environments";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { IssueGlyph } from "../issue/issuePresentation";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
  useSidebarVisibility,
} from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { AccountMenu } from "./AccountMenu";
import {
  isIssuesPath,
  isPullRequestsPath,
  isRepositoriesPath,
  isWorkflowsPath,
  useNavigateToAgents,
  useSectionPathname,
} from "./mainAppLocation";
import { SidebarTitlebarActions } from "./SidebarChrome";
import { SidebarUpdatePill } from "./SidebarUpdatePill";

/** One of the app's sections, as the icon rail and the keyboard menu's Go to offer it. */
interface AppSection {
  readonly id:
    | "threads"
    | "repositories"
    | "pull-requests"
    | "issues"
    | "workflows"
    | "usage"
    | "settings";
  readonly label: string;
  readonly icon: ReactNode;
  readonly active: boolean;
  readonly open: () => void;
  /** The rail's foot holds it, rather than its top. */
  readonly foot: boolean;
}

/**
 * The app's sections: Agents and Projects, then Changes (where a server supports pull requests),
 * Issues, Workflows, Usage, and Settings. Each opens as the rail's button does.
 */
export function useAppSections(): readonly AppSection[] {
  const gt = useGT();
  const pathname = useLocation({ select: (location) => location.pathname });
  // Settings and Usage open over a section, which stays the one its button marks.
  const sectionPathname = useSectionPathname();
  const navigate = useNavigate();
  const navigateToAgents = useNavigateToAgents();
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const workflowsReachable = useWorkflowEnvironmentIds().length > 0;

  const onSettings = pathname === "/settings" || pathname.startsWith("/settings/");
  const onUsage = pathname === "/usage";
  const onPullRequests = isPullRequestsPath(sectionPathname);
  const onRepositories = isRepositoriesPath(sectionPathname);
  const onIssues = isIssuesPath(sectionPathname);
  const onWorkflows = isWorkflowsPath(sectionPathname);
  const onThreads =
    !onPullRequests &&
    !onIssues &&
    !onWorkflows &&
    !onRepositories &&
    !sectionPathname.startsWith("/projects/");

  return [
    {
      id: "threads",
      label: gt("Agents"),
      icon: <MessagesSquare />,
      active: onThreads,
      open: () => void navigateToAgents(),
      foot: false,
    },
    {
      id: "repositories",
      label: gt("Projects"),
      icon: <FolderIcon />,
      active: onRepositories,
      open: () => void navigate({ to: "/repositories" }),
      foot: false,
    },
    ...(pullRequestsSupported
      ? [
          {
            id: "pull-requests" as const,
            label: gt("Changes"),
            icon: <PullRequestGlyph.pullRequest />,
            active: onPullRequests,
            open: () =>
              void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() }),
            foot: false,
          },
        ]
      : []),
    ...(issuesSupported
      ? [
          {
            id: "issues" as const,
            label: gt("Issues"),
            icon: <IssueGlyph.issue />,
            active: onIssues,
            open: () => void navigate({ to: "/issues", search: readIssueListPreferences() }),
            foot: false,
          },
        ]
      : []),
    ...(workflowsReachable
      ? [
          {
            id: "workflows" as const,
            label: gt("Workflows"),
            icon: <WorkflowIcon />,
            active: onWorkflows,
            open: () => void navigate({ to: "/workflows" }),
            foot: false,
          },
        ]
      : []),
    {
      id: "usage",
      label: gt("Usage"),
      icon: <ChartNoAxesColumnIcon />,
      active: onUsage,
      open: () => void navigate({ to: "/usage" }),
      foot: true,
    },
    {
      id: "settings",
      label: gt("Settings"),
      icon: <SettingsIcon />,
      active: onSettings,
      open: () => void navigate({ to: "/settings" }),
      foot: true,
    },
  ];
}

/**
 * The far-left icon rail: sections, with Usage and Settings at its foot. It stays when the sidebar
 * collapses; the sidebar toggle starts the title bar just past it (or past the macOS window
 * buttons), at `--rail-toggle-left`. Narrow windows have no rail. It is the leftmost focus place.
 */
export function AppIconRail() {
  const isMobile = useMediaQuery("max-md");
  const sidebarOpen = useSidebarVisibility();
  const sections = useAppSections();
  if (isMobile) return null;

  const item = (section: AppSection) => (
    <RailItem
      key={section.id}
      label={section.label}
      icon={section.icon}
      active={section.active}
      onClick={section.open}
    />
  );

  return (
    <>
      <div
        aria-hidden
        data-app-rail-cap=""
        className={cn(
          "fixed top-0 left-0 flex h-(--workspace-topbar-height) w-11 items-center justify-center bg-sidebar",
          isElectron && "drag-region",
        )}
      />
      {/* The sidebar's toggle, where the sidebar's title-bar row starts. */}
      <div
        data-app-rail-toggle=""
        className="fixed top-[var(--workspace-controls-top)] left-(--rail-toggle-left,--spacing(1.5)) z-50 flex h-(--workspace-topbar-height) items-center [-webkit-app-region:no-drag]"
      >
        <SidebarMenu>
          <SidebarToggleItem />
        </SidebarMenu>
        {/* Shown exactly when the title bar makes room for them (`workspaceTitlebar.ts`). */}
        <SidebarTitlebarActions className="-ml-0.5 hidden [[data-sidebar-drag-state=collapsed]_&]:flex [[data-sidebar-state=collapsed]:not([data-sidebar-drag-state=expanded])_&]:flex" />
      </div>
      {sidebarOpen ? (
        // Where the open sidebar meets the rail and the title bar, its corner rounds as the tab
        // in front does: the rail's colour outside the curve, the sidebar's within.
        <div
          aria-hidden
          data-app-rail-corner=""
          className="pointer-events-none fixed top-[calc(var(--workspace-topbar-height)-1px)] left-[calc(--spacing(11)-1px)] z-30 size-[calc(var(--radius-md)+1px)] bg-sidebar"
        >
          <span className="absolute inset-0 rounded-tl-md border-t border-l border-border bg-(--astrolabe-canvas)" />
        </div>
      ) : (
        // With the sidebar collapsed, the content's top-left corner, where the rail's edge meets
        // the title bar's bottom border, rounds the same way: the rail's colour outside the
        // curve, the two borders joined along it, and whatever the content draws within.
        <div
          aria-hidden
          data-app-rail-corner="collapsed"
          className="pointer-events-none fixed top-[calc(var(--workspace-topbar-height)-1px)] left-[calc(--spacing(11)-1px)] z-30 size-[calc(var(--radius-md)+1px)]"
        />
      )}
      <nav
        // Astrolabe: F6 stops at the rail before the sidebar.
        {...workspaceAreaProps("rail", -1, "Sections")}
        role="navigation"
        data-app-rail=""
        className="fixed top-[calc(var(--workspace-topbar-height)-1px)] bottom-0 left-0 z-20 flex w-11 flex-col items-center border-r border-border bg-sidebar py-2"
      >
        <SidebarMenu className="items-center">
          {sections.filter((section) => !section.foot).map(item)}
        </SidebarMenu>
        <SidebarMenu className="mt-auto items-center">
          <SidebarUpdatePill inRail />
          {sections
            .filter((section) => section.foot)
            .map((section) =>
              // Settings is the account menu wherever sign-in is set up.
              section.id === "settings" && hasCloudPublicConfig() ? (
                <SidebarMenuItem key={section.id} className="relative">
                  {section.active ? <ActiveBar /> : null}
                  <AccountMenu side="right" active={section.active} />
                </SidebarMenuItem>
              ) : (
                item(section)
              ),
            )}
        </SidebarMenu>
      </nav>
    </>
  );
}

/** The sidebar's toggle (`sidebar.toggle`), at the start of the title bar beside the rail. */
function SidebarToggleItem() {
  const gt = useGT();
  const { toggleSidebar } = useSidebar();
  const open = useSidebarVisibility();
  const usagePageOpen = useLocation({ select: (location) => location.pathname === "/usage" });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const shortcutLabel = shortcutLabelForCommand(keybindings, "sidebar.toggle", {
    context: { usagePageOpen },
  });
  // Usage has no sidebar to toggle (see `AppSidebarLayout`).
  if (usagePageOpen) return null;
  return (
    <RailItem
      label={gt("Toggle main sidebar")}
      tooltip={
        shortcutLabel
          ? gt("Toggle main sidebar ({shortcut})", { shortcut: shortcutLabel })
          : gt("Toggle main sidebar")
      }
      icon={open ? <PanelLeftCloseIcon className="size-4" /> : <PanelLeftIcon className="size-4" />}
      active={false}
      pressed={open}
      onClick={toggleSidebar}
    />
  );
}

/**
 * One section: an icon with its name in a tooltip, marked by a bar on the rail's edge when
 * current. The sidebar's toggle is one too, `pressed` while the sidebar is open.
 */
function RailItem({
  label,
  tooltip = label,
  icon,
  active,
  pressed,
  onClick,
}: {
  label: string;
  tooltip?: string;
  icon: ReactNode;
  active: boolean;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <SidebarMenuItem className="relative">
      {active ? <ActiveBar /> : null}
      <Tooltip>
        <TooltipTrigger
          render={
            <SidebarMenuButton
              aria-label={label}
              aria-current={active ? "page" : undefined}
              aria-pressed={pressed}
              isActive={active}
              onClick={onClick}
              size="icon"
              // Walked as a list from the keyboard (`placeLists.ts`), with the rows' ring.
              focusRing="light"
            >
              {icon}
            </SidebarMenuButton>
          }
        />
        <TooltipPopup side="right">{tooltip}</TooltipPopup>
      </Tooltip>
    </SidebarMenuItem>
  );
}

function ActiveBar() {
  return (
    <span
      aria-hidden
      className="absolute inset-y-2 -start-1.5 w-0.5 rounded-full bg-sidebar-foreground"
    />
  );
}
