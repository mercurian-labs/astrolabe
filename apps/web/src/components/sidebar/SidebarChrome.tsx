import {
  ArrowLeftIcon,
  ChartNoAxesColumnIcon,
  CommandIcon,
  FolderIcon,
  KeyboardIcon,
  MessagesSquare,
  SearchIcon,
  SettingsIcon,
} from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import type { ReactNode } from "react";
import { T, useGT } from "gt-react";
import { memo } from "react";
import { useNavigate } from "@tanstack/react-router";

import { hasCloudPublicConfig } from "../../cloud/publicConfig";
import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { usePullRequestsSupported } from "../../state/environments";
import { openCommandPalette } from "../../commandPaletteBus";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { keyboardMenuSlot } from "../../whichKey/handles";
import {
  resolveEnvironmentIdentificationPillLabel,
  resolveSidebarStageBackdropVariant,
  SidebarStageBackdrop,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { Badge } from "../ui/badge";
import {
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "../ui/sidebar";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { AccountMenu } from "./AccountMenu";
import {
  isIssuesPath,
  isPullRequestsPath,
  isSidebarUtilityPage,
  isRepositoriesPath,
  useNavigateToAgents,
  useSectionPathname,
} from "./mainAppLocation";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";
import { SidebarThreadUndoNotice } from "./SidebarThreadUndoNotice";
import { SidebarProviderUpdatePill } from "./SidebarProviderUpdatePill";
import { SidebarUpdateArchitectureWarning, SidebarUpdatePill } from "./SidebarUpdatePill";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const SidebarChromeHeader = memo(function SidebarChromeHeader({
  isElectron,
}: {
  isElectron: boolean;
}) {
  const stageLabel = useEnvironmentStageLabel();
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const gt = useGT();
  const backdropVariant = resolveSidebarStageBackdropVariant(
    stageLabel,
    environmentIdentificationMode,
  );
  const pillLabel =
    environmentIdentificationMode === "pill"
      ? resolveEnvironmentIdentificationPillLabel(stageLabel)
      : null;

  return (
    // The titlebar row, not a padded SidebarHeader: it aligns to the window controls.
    // Astrolabe: beside the icon rail it keeps the rail's colour (`index.css`).
    <div
      data-sidebar-chrome-header=""
      className={cn(
        // Astrolabe: its bottom border lines up with the tab strip's beside it.
        "relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 border-b border-border pr-2",
        isElectron && "drag-region",
      )}
    >
      {backdropVariant ? <SidebarStageBackdrop variant={backdropVariant} /> : null}
      <div className="relative top-[calc(var(--workspace-controls-top)-env(safe-area-inset-top))] z-10 ml-[calc(var(--workspace-controls-left)+1px-env(safe-area-inset-left))] flex shrink-0 items-center md:hidden">
        <SidebarTrigger
          variant={backdropVariant ? "media-navigation" : "ghost"}
          className="relative top-auto translate-y-0"
          aria-label={gt("Toggle main sidebar")}
        />
      </div>
      {/* One visible line: the pill wraps onto the clipped second line once it no longer fits.
          The padding clears the window's own controls and the sidebar toggle drawn over the row
          (beside the icon rail the toggle is the rail's, `AppIconRail`). */}
      <div className="relative z-10 flex h-8 min-w-0 flex-1 flex-wrap content-start items-center gap-x-2 overflow-hidden py-0.5 md:pl-(--workspace-titlebar-content-left)">
        {pillLabel ? (
          <div data-environment-pill className="flex h-7 items-center">
            <Badge data-environment-identification="pill" size="sm" variant="secondary">
              {pillLabel}
            </Badge>
          </div>
        ) : null}
      </div>
      <SidebarTitlebarActions />
    </div>
  );
});

/**
 * Search, the Command Palette and the keyboard menu, at the header row's end. Beside the icon
 * rail, a collapsed sidebar leaves them in the title bar after its toggle (`AppIconRail`).
 */
export function SidebarTitlebarActions({ className }: { className?: string }) {
  const gt = useGT();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const withShortcut = (label: string, command: Parameters<typeof shortcutLabelForCommand>[1]) => {
    const shortcut = shortcutLabelForCommand(keybindings, command);
    return shortcut ? `${label} (${shortcut})` : label;
  };
  // Pressing one leaves focus where it was, so what opens acts on the focused chat or pane.
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <div
      data-sidebar-titlebar-actions=""
      className={cn("relative z-10 flex shrink-0 items-center", className)}
    >
      <SidebarHeaderIconButton
        label={gt("Search")}
        tooltip={withShortcut(gt("Search"), "commandPalette.toggle")}
        onMouseDown={keepFocus}
        onClick={() => openCommandPalette()}
      >
        <SearchIcon />
      </SidebarHeaderIconButton>
      <SidebarHeaderIconButton
        label={gt("Command Palette")}
        tooltip={withShortcut(gt("Command Palette"), "commandLine.open")}
        onMouseDown={keepFocus}
        onClick={() => openCommandPalette({ query: ":" })}
      >
        <CommandIcon />
      </SidebarHeaderIconButton>
      <SidebarHeaderIconButton
        label={gt("Keyboard menu")}
        tooltip={withShortcut(gt("Keyboard menu"), "whichKey.open")}
        data-keyboard-menu-toggle=""
        onMouseDown={keepFocus}
        onClick={() => keyboardMenuSlot.get()?.toggle()}
      >
        <KeyboardIcon />
      </SidebarHeaderIconButton>
    </div>
  );
}

function SidebarUtilityItem({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <SidebarMenuItem className="shrink-0">
      <SharedTooltipTrigger
        render={
          <SidebarMenuButton aria-label={label} onClick={onClick} size="icon">
            {icon}
          </SidebarMenuButton>
        }
        label={label}
      />
    </SidebarMenuItem>
  );
}

const SidebarUtilityMenu = memo(function SidebarUtilityMenu() {
  const navigate = useNavigate();
  const navigateToAgents = useNavigateToAgents();
  const gt = useGT();
  const { isMobile, setOpenMobile } = useSidebar();
  // Settings and Usage open over a section, which keeps its footer.
  const sectionPathname = useSectionPathname();
  const isOnUtilityPage = isSidebarUtilityPage(sectionPathname);
  const isOnRepositories = isRepositoriesPath(sectionPathname);
  const isOnPullRequests = isPullRequestsPath(sectionPathname);
  // Issues has no button of its own here, so Changes' gives way to Agents there too.
  const isOnIssues = isIssuesPath(sectionPathname);
  const pullRequestsSupported = usePullRequestsSupported();
  const closeMobileSidebar = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const handlePullRequestsClick = () => {
    closeMobileSidebar();
    void navigate({
      to: "/pull-requests",
      search: readPullRequestListPreferences(),
    });
  };
  const handleSettingsClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/settings" });
  };
  const handleRepositoriesClick = () => {
    closeMobileSidebar();
    void navigate({ to: "/repositories" });
  };

  const handleUsageClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
    void navigate({ to: "/usage" });
  };

  const handleBackClick = () => {
    closeMobileSidebar();
    void navigateToAgents();
  };

  // Astrolabe: on desktop the icon rail holds the sections, Agents among them as the way back,
  // and the update control above Settings, so the footer's row holds only the undo notice.
  if (!isMobile) {
    return (
      <SidebarMenu className="flex-row items-center empty:hidden">
        <SidebarThreadUndoNotice />
      </SidebarMenu>
    );
  }

  // Where sign-in is set up, Settings is the account menu, and it stays beside Back so
  // signing in or out is reachable from the utility pages too.
  const accountMenu = hasCloudPublicConfig() ? (
    <SidebarMenuItem className="shrink-0">
      <AccountMenu side="top" onNavigate={closeMobileSidebar} />
    </SidebarMenuItem>
  ) : null;

  return (
    <SidebarMenu className="flex-row items-center">
      {isOnUtilityPage ? (
        <>
          <SidebarMenuItem className="min-w-0 flex-1">
            <SidebarMenuButton onClick={handleBackClick}>
              <ArrowLeftIcon />
              <span>
                <T>Back</T>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {accountMenu}
        </>
      ) : (
        <>
          {accountMenu ?? (
            <SidebarUtilityItem
              icon={<SettingsIcon />}
              label={gt("Settings")}
              onClick={handleSettingsClick}
            />
          )}
          {isOnRepositories ? (
            <SidebarUtilityItem
              icon={<MessagesSquare />}
              label={gt("Agents")}
              onClick={handleBackClick}
            />
          ) : (
            <SidebarUtilityItem
              icon={<FolderIcon />}
              label={gt("Projects")}
              onClick={handleRepositoriesClick}
            />
          )}
          {isOnPullRequests || isOnIssues ? (
            <SidebarUtilityItem
              icon={<MessagesSquare />}
              label={gt("Agents")}
              onClick={handleBackClick}
            />
          ) : pullRequestsSupported ? (
            <SidebarUtilityItem
              icon={<PullRequestGlyph.pullRequest />}
              label={gt("Changes")}
              onClick={handlePullRequestsClick}
            />
          ) : null}
          <SidebarUtilityItem
            icon={<ChartNoAxesColumnIcon />}
            label={gt("Usage")}
            onClick={handleUsageClick}
          />
        </>
      )}
      <SidebarThreadUndoNotice />
      <SidebarUpdatePill />
    </SidebarMenu>
  );
});

export const SidebarChromeFooter = memo(function SidebarChromeFooter() {
  return (
    <SidebarFooter>
      <SidebarProviderUpdatePill />
      <SidebarUpdateArchitectureWarning />
      <SidebarUtilityMenu />
    </SidebarFooter>
  );
});
