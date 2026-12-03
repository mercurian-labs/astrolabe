import {
  CommandId,
  EventId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderInstanceId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TurnItemId,
  type OrchestrationProjectShell,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2Run,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2ShellSnapshot,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2TurnItem,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

// Fixed clock and ids: every generated artifact must be byte-identical across runs.
export const at = (second: number) => DateTime.makeUnsafe(Date.UTC(2026, 11, 1, 12, 0, second));

export const projectId = ProjectId.make("project-almagist");
export const threadId = ThreadId.make("thread-almagist");
export const otherThreadId = ThreadId.make("thread-almagist-other");
export const runId = RunId.make("run-almagist-1");
export const userMessageId = MessageId.make("message-user-1");
const assistantMessageId = MessageId.make("message-assistant-1");
const nodeId = NodeId.make("node-almagist-root");
export const approvalRequestId = RuntimeRequestId.make("request-approval-1");
const providerInstanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId: providerInstanceId, model: "gpt-5.4" };

export const project: OrchestrationProjectShell = {
  id: projectId,
  title: "Almagist",
  workspaceRoot: "/workspace/almagist",
  repositoryIdentity: null,
  defaultModelSelection: null,
  scripts: [],
  createdAt: "2026-12-01T12:00:00.000Z",
  updatedAt: "2026-12-01T12:00:00.000Z",
};

export const repositoryIdentity = {
  canonicalKey: "github.com/example/almagist",
  locator: {
    source: "git-remote" as const,
    remoteName: "origin",
    remoteUrl: "https://github.com/example/almagist.git",
  },
};

export function threadShell(
  overrides: Partial<OrchestrationV2ThreadShell> = {},
): OrchestrationV2ThreadShell {
  return {
    id: threadId,
    projectId,
    title: "Port the reducer",
    providerInstanceId,
    modelSelection,
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    activeProviderThreadId: null,
    lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
    forkedFrom: null,
    createdBy: "user",
    creationSource: "web",
    latestRunId: null,
    activeRunId: null,
    status: "idle",
    pendingRuntimeRequest: null,
    latestVisibleMessage: null,
    latestUserMessageAt: null,
    hasActionableProposedPlan: false,
    itemCount: 0,
    visibleItemCount: 0,
    createdAt: at(0),
    updatedAt: at(0),
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    lastVisitedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function shellSnapshot(
  overrides: Partial<OrchestrationV2ShellSnapshot> = {},
): OrchestrationV2ShellSnapshot {
  return {
    schemaVersion: 1,
    snapshotSequence: 10,
    projects: [project],
    threads: [threadShell()],
    archivedThreads: [],
    ...overrides,
  };
}

export const run = (
  status: OrchestrationV2Run["status"],
  completedAt: DateTime.Utc | null = null,
): OrchestrationV2Run => ({
  id: runId,
  threadId,
  ordinal: 1,
  providerInstanceId,
  modelSelection,
  providerThreadId: null,
  userMessageId,
  rootNodeId: null,
  activeAttemptId: null,
  status,
  requestedAt: at(1),
  startedAt: status === "queued" ? null : at(1),
  completedAt,
  checkpointId: null,
  contextHandoffId: null,
});

const itemBase = (id: string, ordinal: number, second: number) => ({
  id: TurnItemId.make(id),
  threadId,
  runId,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal,
  title: null,
  startedAt: at(second),
  updatedAt: at(second),
});

export const userMessageItem: OrchestrationV2TurnItem = {
  ...itemBase("item-user-1", 1, 1),
  status: "completed",
  completedAt: at(1),
  type: "user_message",
  createdBy: "user",
  creationSource: "web",
  messageId: userMessageId,
  inputIntent: "turn_start",
  text: "Port the shell reducer to OCaml and prove parity.",
  attachments: [],
};

export function assistantItem(text: string, streaming: boolean, second: number) {
  return {
    ...itemBase("item-assistant-1", 6, second),
    status: streaming ? "running" : "completed",
    completedAt: streaming ? null : at(second),
    type: "assistant_message",
    messageId: assistantMessageId,
    text,
    streaming,
  } satisfies OrchestrationV2TurnItem;
}

export function commandItem(
  status: "running" | "completed" | "failed",
  second: number,
  input = "pnpm test --filter almagist",
) {
  return {
    ...itemBase("item-command-1", 2, second),
    status,
    completedAt: status === "running" ? null : at(second),
    type: "command_execution",
    input,
    ...(status === "running"
      ? {}
      : status === "completed"
        ? { output: "12 passed", exitCode: 0 }
        : { output: "1 failed", exitCode: 1 }),
  } satisfies OrchestrationV2TurnItem;
}

export function fileChangeItem(second: number) {
  return {
    ...itemBase("item-file-1", 3, second),
    status: "completed",
    completedAt: at(second),
    type: "file_change",
    fileName: "lib/almagist_core.ml",
    additions: 42,
    deletions: 3,
    changes: [{ operation: "update", path: "lib/almagist_core.ml" }],
  } satisfies OrchestrationV2TurnItem;
}

export function mcpToolItem(status: "running" | "completed", second: number) {
  return {
    ...itemBase("item-mcp-1", 4, second),
    status,
    completedAt: status === "running" ? null : at(second),
    type: "dynamic_tool",
    toolName: "mcp__t3-code__t3_thread_read",
    input: { threadId: "thread-almagist-other" },
    ...(status === "completed" ? { output: { title: "Reducer port", status: "idle" } } : {}),
  } satisfies OrchestrationV2TurnItem;
}

export function approvalItem(status: "running" | "completed", second: number) {
  return {
    ...itemBase("item-approval-1", 5, second),
    status,
    completedAt: status === "running" ? null : at(second),
    type: "approval_request",
    requestId: approvalRequestId,
    requestKind: "command",
    prompt: "Run `dune build @runtest`?",
  } satisfies OrchestrationV2TurnItem;
}

export function approvalRequest(
  status: "pending" | "resolved",
  second: number,
): OrchestrationV2RuntimeRequest {
  return {
    id: approvalRequestId,
    nodeId,
    providerTurnId: null,
    nativeRequestRef: null,
    kind: "command",
    status,
    responseCapability: { type: "message" },
    createdAt: at(4),
    resolvedAt: status === "resolved" ? at(second) : null,
    ...(status === "resolved" ? { decision: "accept" as const } : {}),
  };
}

export function threadProjection(
  overrides: Partial<OrchestrationV2ThreadProjection> = {},
): OrchestrationV2ThreadProjection {
  const shell = threadShell();
  return {
    thread: {
      id: shell.id,
      projectId: shell.projectId,
      title: shell.title,
      providerInstanceId: shell.providerInstanceId,
      modelSelection: shell.modelSelection,
      runtimeMode: shell.runtimeMode,
      interactionMode: shell.interactionMode,
      branch: shell.branch,
      worktreePath: shell.worktreePath,
      activeProviderThreadId: shell.activeProviderThreadId,
      lineage: shell.lineage,
      forkedFrom: shell.forkedFrom,
      createdBy: shell.createdBy,
      creationSource: shell.creationSource,
      createdAt: at(0),
      updatedAt: at(0),
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      lastVisitedAt: null,
      deletedAt: null,
    },
    runs: [],
    attempts: [],
    nodes: [],
    subagents: [],
    providerSessions: [],
    providerThreads: [],
    providerTurns: [],
    runtimeRequests: [],
    messages: [],
    plans: [],
    turnItems: [],
    checkpointScopes: [],
    checkpoints: [],
    contextHandoffs: [],
    contextTransfers: [],
    visibleTurnItems: [],
    updatedAt: at(0),
    ...overrides,
  };
}

/** The projection a server snapshots after the user's message started run 1. */
export const startedProjection = threadProjection({
  runs: [run("running")],
  turnItems: [userMessageItem],
  updatedAt: at(1),
});

let eventCounter = 0;
export function resetEventIds() {
  eventCounter = 0;
}

type EventOf<T extends OrchestrationV2DomainEvent["type"]> = Extract<
  OrchestrationV2DomainEvent,
  { readonly type: T }
>;

export function domainEvent<T extends OrchestrationV2DomainEvent["type"]>(
  type: T,
  payload: EventOf<T>["payload"],
  second: number,
): OrchestrationV2DomainEvent {
  eventCounter += 1;
  return {
    id: EventId.make(`event-${String(eventCounter).padStart(3, "0")}`),
    threadId,
    runId,
    occurredAt: at(second),
    type,
    payload,
  } as OrchestrationV2DomainEvent;
}

export const commandId = (name: string) => CommandId.make(`command-${name}`);
