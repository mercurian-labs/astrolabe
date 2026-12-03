import type {
  OrchestrationV2TurnItem,
  WorkLogDescribeInput,
  WorkLogDescribeResult,
  WorkLogDisplayAction,
  WorkLogDisplayEntry,
} from "@t3tools/contracts";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import {
  commandlessCommandLabel,
  contextCompactionLabel,
  liveActivityToolStatus,
  resolveWorkEntryToolPresentation,
  summarizeToolGroup,
  toolGroupAction,
  workEntryIndicatesToolFailure,
  type WorkLogPresentationEntry,
  type WorkLogToolLifecycleStatus,
} from "@t3tools/client-runtime/work-log/presentation";
import { extractToolActivityPresentation } from "@t3tools/client-runtime/work-log/tool-presentation";
import * as DateTime from "effect/DateTime";

// Server copy stays English (docs/internals/14_i18n.md); the shared formatters resolve with
// `mFallback`, so the labels match what web and mobile show in English.
const SERVER_LOCALE = "en";

function lifecycleStatus(item: OrchestrationV2TurnItem): WorkLogToolLifecycleStatus {
  switch (item.status) {
    case "pending":
    case "running":
    case "waiting":
      return "inProgress";
    case "idle":
      return "idle";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
    case "interrupted":
      return "stopped";
  }
}

function tone(item: OrchestrationV2TurnItem): WorkLogPresentationEntry["tone"] {
  switch (item.type) {
    case "reasoning":
      return "thinking";
    case "command_execution":
    case "file_change":
    case "file_search":
    case "web_search":
    case "dynamic_tool":
    case "subagent":
      return "tool";
    default:
      return "info";
  }
}

const humanizedType = (type: string) => {
  const words = type.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The row's own words before any shared formatter improves on them. */
function baseLabel(item: OrchestrationV2TurnItem): string {
  const title = item.title?.trim();
  switch (item.type) {
    case "dynamic_tool":
      return title || item.toolName || "Tool call";
    case "file_change":
      return item.changes !== undefined && item.changes.length > 1
        ? `Changed ${item.changes.length} files`
        : `Changed ${item.fileName}`;
    case "compaction":
      return contextCompactionLabel(item);
    case "reasoning":
      return "Thinking";
    case "web_search":
      return title || "Searched the web";
    case "file_search":
      return title || (item.pattern ? `Searched for ${item.pattern}` : "Searched files");
    case "approval_request":
      return title || "Approval requested";
    case "user_input_request":
      return title || "Input requested";
    case "notification":
      return item.summary;
    case "system_notice":
      return item.message;
    default:
      return title || humanizedType(item.type);
  }
}

/** The same `WorkLogPresentationEntry` fields web and mobile derive from an item. */
function presentationEntry(item: OrchestrationV2TurnItem): WorkLogPresentationEntry {
  const common = {
    ...extractToolActivityPresentation(item),
    id: item.id,
    createdAt: DateTime.formatIso(item.startedAt ?? item.updatedAt),
    label: baseLabel(item),
    tone: tone(item),
    itemType: item.type,
    toolLifecycleStatus: lifecycleStatus(item),
    structuredPayload: item,
  } as const;
  const title = item.title?.trim() || undefined;
  switch (item.type) {
    case "reasoning":
      return { ...common, ...(item.text ? { detail: item.text } : {}) };
    case "command_execution":
      return {
        ...common,
        command: item.input,
        rawCommand: item.input,
        toolTitle: title ?? "Command",
        toolData: item,
      };
    case "file_change":
      return {
        ...common,
        changedFiles: item.changes?.length
          ? item.changes.map((change) => change.path)
          : [item.fileName],
        toolTitle: title ?? "File change",
        toolData: item,
      };
    case "file_search":
      return {
        ...common,
        ...(item.pattern ? { detail: item.pattern } : {}),
        toolTitle: title ?? "File search",
        toolData: item,
      };
    case "web_search":
      return {
        ...common,
        ...(item.patterns?.length ? { detail: item.patterns.join(", ") } : {}),
        toolTitle: title ?? "Web search",
        toolData: item,
      };
    case "approval_request":
      return {
        ...common,
        ...(item.prompt ? { detail: item.prompt } : {}),
        requestKind: item.requestKind,
        toolData: item,
      };
    case "dynamic_tool":
      return {
        ...common,
        toolTitle: title ?? item.toolName ?? "Tool",
        toolData: { input: item.input, output: item.output },
      };
    default:
      return { ...common, toolData: item };
  }
}

const compactWhitespace = (text: string) => text.replace(/\s+/g, " ").trim();

/** The collapsed row label, in the order mobile's `workEntryRowLabel` tries them. */
function rowLabel(entry: WorkLogPresentationEntry): string {
  const presentation = resolveWorkEntryToolPresentation(entry);
  if (presentation) return presentation.displayName;
  if (entry.command?.trim()) return compactWhitespace(commandDisplayText(entry.command));
  return (
    commandlessCommandLabel(entry, liveActivityToolStatus(entry.toolLifecycleStatus, false)) ??
    entry.label
  );
}

function rowDetail(entry: WorkLogPresentationEntry, label: string): string | null {
  const detail =
    entry.rawCommand ??
    (entry.changedFiles !== undefined && entry.changedFiles.length > 0
      ? entry.changedFiles.join("\n")
      : entry.detail);
  return detail === undefined || detail.trim() === "" || detail === label ? null : detail;
}

function displayEntry(
  item: OrchestrationV2TurnItem,
  entry: WorkLogPresentationEntry,
): WorkLogDisplayEntry {
  const label = rowLabel(entry);
  const action: WorkLogDisplayAction = toolGroupAction(entry);
  return {
    itemId: item.id,
    itemType: item.type,
    action,
    label,
    detail: rowDetail(entry, label),
    failed: workEntryIndicatesToolFailure(entry),
    status: entry.toolLifecycleStatus ?? "idle",
  };
}

export function describeWorkLog(input: WorkLogDescribeInput): WorkLogDescribeResult {
  const entries = input.items.map(presentationEntry);
  const group = entries.length === 0 ? null : summarizeToolGroup(entries);
  return {
    locale: SERVER_LOCALE,
    entries: input.items.map((item, index) => displayEntry(item, entries[index]!)),
    group: group === null ? null : { label: group.summary, failed: group.hasFailure },
  };
}
