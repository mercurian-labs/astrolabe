// Match the sidebar gap during a drag, before pointer-up commits its visibility. Collapsed beside
// the icon rail, the sidebar's header buttons stay after its toggle and the title bar clears them.
export const COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS =
  "[[data-sidebar-state=collapsed]:not([data-sidebar-drag-state=expanded])_&]:pl-[calc(var(--workspace-titlebar-content-left)+var(--collapsed-titlebar-actions-width,0px))] [[data-sidebar-drag-state=collapsed]_&]:pl-[calc(var(--workspace-titlebar-content-left)+var(--collapsed-titlebar-actions-width,0px))] max-md:[[data-sidebar-state=expanded]_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-drag-state]_&]:transition-none!";
