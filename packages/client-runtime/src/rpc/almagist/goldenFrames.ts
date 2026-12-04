import {
  CommandId,
  EnvironmentAuthorizationError,
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationV2DispatchCommandError,
  ProjectMutationError,
  WS_METHODS,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";

import * as F from "./fixtures.ts";
import {
  chunkFrame,
  encodeDefect,
  encodeExit,
  encodeFrame,
  encodePayload,
  exitFrame,
  requestFrame,
} from "./wire.ts";

const O = ORCHESTRATION_V2_WS_METHODS;

export interface GoldenFrame {
  readonly name: string;
  readonly direction: "client" | "server";
  /** The RPC whose schemas encode the frame's payload, chunk values or exit. */
  readonly rpc: string | null;
  readonly description: string;
  /** One WebSocket text frame, byte for byte. */
  readonly frame: string;
}

const client = (
  name: string,
  rpc: string | null,
  description: string,
  frame: string,
): GoldenFrame => ({
  name,
  direction: "client",
  rpc,
  description,
  frame,
});

const server = (
  name: string,
  rpc: string | null,
  description: string,
  frame: string,
): GoldenFrame => ({
  name,
  direction: "server",
  rpc,
  description,
  frame,
});

const sendMessage = {
  type: "message.dispatch",
  commandId: F.commandId("send-1"),
  threadId: F.threadId,
  messageId: F.userMessageId,
  text: "Port the shell reducer to OCaml and prove parity.",
  attachments: [],
  createdBy: "user",
  creationSource: "web",
  dispatchMode: { type: "start_immediately" },
};

const createThread = {
  type: "thread.create",
  commandId: F.commandId("create-1"),
  threadId: F.threadId,
  projectId: F.projectId,
  title: "Port the reducer",
  modelSelection: { instanceId: "codex", model: "gpt-5.4" },
  runtimeMode: "full-access",
  interactionMode: "default",
  branch: null,
  worktreePath: null,
  createdBy: "user",
  creationSource: "web",
};

const lifecycle = (id: number, name: string, description: string, command: object) =>
  client(
    `request.dispatchCommand.${name}`,
    O.dispatchCommand,
    description,
    requestFrame(id, O.dispatchCommand, {
      commandId: F.commandId(name),
      threadId: F.threadId,
      ...command,
    }),
  );

const imageAttachment = {
  type: "image",
  id: F.pendingAttachmentId,
  name: "reducer.png",
  mimeType: "image/png",
  sizeBytes: 48213,
};

const message = (name: string, text: string, fields: object) => ({
  type: "message.dispatch",
  commandId: F.commandId(name),
  threadId: F.threadId,
  messageId: F.queuedMessageId,
  text,
  attachments: [],
  createdBy: "user",
  creationSource: "web",
  ...fields,
});

/** Phase 1 sidebar lifecycle: every command a thread row's menu sends. */
function threadLifecycleFrames(): ReadonlyArray<GoldenFrame> {
  return [
    lifecycle(14, "renameThread", "Rename a thread.", {
      type: "thread.metadata.update",
      title: "Port the shell reducer",
    }),
    lifecycle(15, "pinThread", "Pin a thread to the top of the sidebar.", { type: "thread.pin" }),
    lifecycle(16, "unpinThread", "Unpin a thread.", { type: "thread.unpin" }),
    lifecycle(17, "snoozeThread", "Hide a thread until a time.", {
      type: "thread.snooze",
      snoozedUntil: "2026-12-02T09:00:00.000Z",
    }),
    lifecycle(18, "unsnoozeThread", "Bring a snoozed thread back now.", {
      type: "thread.unsnooze",
      reason: "user",
    }),
    lifecycle(19, "settleThread", "Mark a thread done.", { type: "thread.settle" }),
    lifecycle(20, "unsettleThread", "Move a settled thread back to Active.", {
      type: "thread.unsettle",
      reason: "user",
    }),
    lifecycle(21, "archiveThread", "Archive a thread.", { type: "thread.archive" }),
    lifecycle(22, "unarchiveThread", "Restore an archived thread.", { type: "thread.unarchive" }),
    lifecycle(23, "markUnread", "Mark a thread unread.", { type: "thread.mark-unread" }),
    lifecycle(24, "visitThread", "Record that the user opened a thread; clears unread.", {
      type: "thread.visit",
      visitedAt: "2026-12-01T12:00:10.000Z",
      opened: true,
    }),
    lifecycle(25, "deleteThread", "Delete a thread and its content.", { type: "thread.delete" }),
  ];
}

function projectFrames(): ReadonlyArray<GoldenFrame> {
  const mutation = (id: number, name: string, description: string, payload: object) =>
    client(
      `request.projects.mutate.${name}`,
      WS_METHODS.projectsMutate,
      description,
      requestFrame(id, WS_METHODS.projectsMutate, {
        commandId: F.commandId(name),
        projectId: F.projectId,
        ...payload,
      }),
    );
  const project = {
    id: F.projectId,
    title: "Almagist",
    workspaceRoot: "/workspace/almagist",
    defaultModelSelection: null,
    scripts: [],
    pinnedAt: "2026-12-01T12:00:05.000Z",
    archivedAt: null,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:05.000Z",
    deletedAt: null,
  };
  return [
    mutation(26, "createProject", "Add an existing folder as a project.", {
      type: "project.create",
      title: "Almagist",
      workspaceRoot: "/workspace/almagist",
    }),
    mutation(27, "pinProject", "Pin a project.", { type: "project.update", pinned: true }),
    mutation(28, "archiveProject", "Archive a project; its threads and files stay.", {
      type: "project.update",
      archived: true,
    }),
    client(
      "request.projects.createNew",
      WS_METHODS.projectsCreateNew,
      "Create a new, empty project folder on the server.",
      requestFrame(29, WS_METHODS.projectsCreateNew, { name: "Almagist scratch" }),
    ),
    server(
      "exit.projects.mutate.success",
      WS_METHODS.projectsMutate,
      "The project as the server now has it.",
      exitFrame(27, WS_METHODS.projectsMutate, Exit.succeed(project)),
    ),
    server(
      "exit.projects.mutate.failure",
      WS_METHODS.projectsMutate,
      "A typed project mutation failure.",
      exitFrame(
        26,
        WS_METHODS.projectsMutate,
        Exit.fail(
          new ProjectMutationError({
            commandId: CommandId.make("command-createProject"),
            message: "Folder /workspace/almagist does not exist.",
          }),
        ),
      ),
    ),
    server(
      "exit.projects.createNew.success",
      WS_METHODS.projectsCreateNew,
      "The new project's id and folder.",
      exitFrame(
        29,
        WS_METHODS.projectsCreateNew,
        Exit.succeed({ projectId: F.projectId, workspaceRoot: "/workspace/almagist-scratch" }),
      ),
    ),
  ];
}

/** Questions, plan mode, approvals, queue and steer, and per-thread configuration. */
function agentTurnFrames(): ReadonlyArray<GoldenFrame> {
  return [
    client(
      "request.launchThread",
      O.launchThread,
      "Create a thread and send its first message in one call, the way the composer starts a new thread.",
      requestFrame(30, O.launchThread, {
        commandId: F.commandId("launch-1"),
        creationSource: "web",
        threadId: F.threadId,
        projectId: F.projectId,
        title: "Port the reducer",
        generateTitle: true,
        modelSelection: { instanceId: "codex", model: "gpt-5.4" },
        runtimeMode: "full-access",
        interactionMode: "default",
        workspaceStrategy: { type: "root" },
        initialMessage: {
          messageId: F.userMessageId,
          text: "Port the shell reducer to OCaml and prove parity.",
          attachments: [],
        },
      }),
    ),
    server(
      "exit.launchThread.success",
      O.launchThread,
      "The new thread's projection; subscribe to the thread for what follows.",
      exitFrame(
        30,
        O.launchThread,
        Exit.succeed({
          threadId: F.threadId,
          projection: F.startedProjection,
          resumed: false,
          sequence: 3,
        }),
      ),
    ),
    lifecycle(31, "respondQuestion", "Answer an `ask_question` user-input request.", {
      type: "runtime-request.respond",
      requestId: F.questionRequestId,
      answers: { scope: "Shell" },
    }),
    lifecycle(32, "dismissQuestion", "Dismiss a user-input request without answering.", {
      type: "thread.user-input.dismiss",
      requestId: F.questionRequestId,
    }),
    lifecycle(33, "respondApproval.acceptForSession", "Approve for the rest of the session.", {
      type: "runtime-request.respond",
      requestId: F.approvalRequestId,
      decision: "acceptForSession",
    }),
    lifecycle(34, "respondApproval.decline", "Decline an approval and tell the agent why.", {
      type: "runtime-request.respond",
      requestId: F.approvalRequestId,
      decision: "decline",
      feedback: "Run the unit tests only.",
    }),
    lifecycle(35, "setInteractionMode.plan", "Switch the thread to plan mode.", {
      type: "thread.interaction-mode.set",
      interactionMode: "plan",
    }),
    lifecycle(36, "setInteractionMode.default", "Leave plan mode before implementing.", {
      type: "thread.interaction-mode.set",
      interactionMode: "default",
    }),
    client(
      "request.dispatchCommand.implementPlan",
      O.dispatchCommand,
      "Proceed with a proposed plan: a message that names the plan it implements.",
      requestFrame(
        37,
        O.dispatchCommand,
        message("implementPlan", "Implement the plan.", {
          sourcePlanRef: { threadId: F.threadId, planId: F.planId },
          dispatchMode: { type: "start_immediately" },
        }),
      ),
    ),
    lifecycle(38, "setModelSelection", "Change the thread's model.", {
      type: "thread.model-selection.set",
      modelSelection: {
        instanceId: "codex",
        model: "gpt-5.4-mini",
        options: [{ id: "reasoningEffort", value: "high" }],
      },
    }),
    lifecycle(39, "setRuntimeMode", "Change what the agent may do without asking.", {
      type: "thread.runtime-mode.set",
      runtimeMode: "approval-required",
    }),
    client(
      "request.dispatchCommand.queueMessage",
      O.dispatchCommand,
      "Composer mode `queue`: run after the active run.",
      requestFrame(
        40,
        O.dispatchCommand,
        message("queue-1", "Then port the thread reducer.", {
          dispatchMode: { type: "queue_after_active" },
        }),
      ),
    ),
    client(
      "request.dispatchCommand.steerMessage",
      O.dispatchCommand,
      "Composer mode `steer`: add to the active run.",
      requestFrame(
        41,
        O.dispatchCommand,
        message("steer-1", "Keep the OCaml module names short.", {
          deliveryIntent: "steer",
          dispatchMode: { type: "start_immediately" },
        }),
      ),
    ),
    client(
      "request.dispatchCommand.restartMessage",
      O.dispatchCommand,
      "Composer mode `restart`: stop the active run and start over with this message.",
      requestFrame(
        42,
        O.dispatchCommand,
        message("restart-1", "Start again with the thread reducer.", {
          deliveryIntent: "restart",
          dispatchMode: { type: "start_immediately" },
        }),
      ),
    ),
    lifecycle(43, "queuedRunEdit", "Edit a queued message before it runs.", {
      type: "queued-run.edit",
      runId: F.queuedRunId,
      text: "Then port the thread reducer and its tests.",
    }),
    lifecycle(44, "queuedRunReorder", "Move a queued message to the front of the queue.", {
      type: "queued-run.reorder",
      runId: F.queuedRunId,
      beforeRunId: null,
    }),
    lifecycle(45, "queuedRunCancel", "Remove a queued message.", {
      type: "queued-run.cancel",
      runId: F.queuedRunId,
    }),
    lifecycle(46, "promoteToSteer", "Send a queued message into the active run now.", {
      type: "queued-message.promote-to-steer",
      queuedRunId: F.queuedRunId,
      targetRunId: F.runId,
    }),
    client(
      "request.server.getConfig",
      WS_METHODS.serverGetConfig,
      "One read of the server config: providers, their models and options.",
      requestFrame(47, WS_METHODS.serverGetConfig, {}),
    ),
  ];
}

/** Attachment upload, send and discard; signed asset URLs for previews and downloads. */
function attachmentFrames(): ReadonlyArray<GoldenFrame> {
  const uploadUrl = `/api/attachments/upload/eyJ2ZXJzaW9uIjoxfQ.c2lnbmF0dXJl`;
  return [
    client(
      "request.attachments.createUploadUrl",
      WS_METHODS.attachmentsCreateUploadUrl,
      "Prepare an upload; POST the bytes to the returned URL.",
      requestFrame(48, WS_METHODS.attachmentsCreateUploadUrl, {
        type: "image",
        name: "reducer.png",
        mimeType: "image/png",
        sizeBytes: 48213,
      }),
    ),
    server(
      "exit.attachments.createUploadUrl.success",
      WS_METHODS.attachmentsCreateUploadUrl,
      "A pending attachment id and its signed, single-file upload URL.",
      exitFrame(
        48,
        WS_METHODS.attachmentsCreateUploadUrl,
        Exit.succeed({
          attachmentId: F.pendingAttachmentId,
          relativeUrl: uploadUrl,
          expiresAt: 1764590400000,
        }),
      ),
    ),
    client(
      "request.dispatchCommand.sendWithAttachment",
      O.dispatchCommand,
      "Send a message carrying the uploaded attachment by its pending id.",
      requestFrame(
        49,
        O.dispatchCommand,
        message("send-attachment-1", "What does this diagram show?", {
          attachments: [imageAttachment],
          dispatchMode: { type: "start_immediately" },
        }),
      ),
    ),
    client(
      "request.attachments.delete",
      WS_METHODS.attachmentsDelete,
      "Discard an uploaded attachment the user removed before sending.",
      requestFrame(50, WS_METHODS.attachmentsDelete, { attachmentId: F.pendingAttachmentId }),
    ),
    server(
      "exit.attachments.delete.success",
      WS_METHODS.attachmentsDelete,
      "Discarding succeeds with no value, also for an id that is gone.",
      exitFrame(50, WS_METHODS.attachmentsDelete, Exit.void),
    ),
    client(
      "request.assets.createUrl",
      WS_METHODS.assetsCreateUrl,
      "Mint a signed URL to show a sent attachment inline.",
      requestFrame(51, WS_METHODS.assetsCreateUrl, {
        resource: {
          _tag: "attachment",
          attachmentId: F.pendingAttachmentId,
          mimeType: "image/png",
          disposition: "inline",
        },
      }),
    ),
    server(
      "exit.assets.createUrl.success",
      WS_METHODS.assetsCreateUrl,
      "A signed URL: GET it with no Authorization header until `expiresAt`.",
      exitFrame(
        51,
        WS_METHODS.assetsCreateUrl,
        Exit.succeed({
          relativeUrl: "/api/assets/eyJ2ZXJzaW9uIjoxfQ.c2lnbmF0dXJl/reducer.png",
          expiresAt: 1764590400000,
          imageDimensions: { width: 1280, height: 720 },
        }),
      ),
    ),
  ];
}

/** Server pushes the sidebar and timeline show for the Phase 1 loop. */
function phaseOneServerFrames(): ReadonlyArray<GoldenFrame> {
  return [
    server(
      "chunk.subscribeShell.lifecycleDeltas",
      O.subscribeShell,
      "A pinned thread, and a settled thread that was archived and so leaves the active rows.",
      chunkFrame(3, O.subscribeShell, [
        {
          kind: "thread.updated",
          sequence: 13,
          location: "active",
          thread: F.threadShell({
            pinnedAt: F.at(10),
            pinOrderKey: "a0",
            updatedAt: F.at(10),
          }),
        },
        {
          kind: "thread.updated",
          sequence: 14,
          location: "archive",
          thread: F.threadShell({
            id: F.otherThreadId,
            lineage: {
              rootThreadId: F.otherThreadId,
              parentThreadId: null,
              relationshipToParent: null,
            },
            settledOverride: "settled",
            settledAt: F.at(11),
            archivedAt: F.at(12),
          }),
        },
      ]),
    ),
    server(
      "chunk.subscribeThread.userInputRequest",
      O.subscribeThread,
      "An `ask_question` request: the runtime request and its timeline row.",
      chunkFrame(5, O.subscribeThread, [
        {
          kind: "event",
          sequence: 24,
          event: F.domainEvent("runtime-request.updated", F.questionRequest("pending", 4), 4),
        },
        {
          kind: "event",
          sequence: 25,
          event: F.domainEvent("turn-item.updated", F.questionItem("running", 4), 4),
        },
      ]),
    ),
  ];
}

export function buildGoldenFrames(): ReadonlyArray<GoldenFrame> {
  F.resetEventIds();
  const dispatchError = new OrchestrationV2DispatchCommandError({
    commandId: F.commandId("send-1"),
    commandType: "message.dispatch",
    message: "Thread thread-almagist does not exist.",
  });
  const authError = new EnvironmentAuthorizationError({
    message: "This session cannot operate orchestration.",
    requiredScope: "orchestration:operate",
  });
  return [
    // Client → server
    client(
      "request.server.probe",
      WS_METHODS.serverProbe,
      "Liveness probe with an empty payload.",
      requestFrame(1, WS_METHODS.serverProbe, {}),
    ),
    client(
      "request.subscribeServerConfig",
      WS_METHODS.subscribeServerConfig,
      "Server config stream with no opt-in flags: the server sends the oldest event shapes.",
      requestFrame(2, WS_METHODS.subscribeServerConfig, {}),
    ),
    client(
      "request.subscribeShell",
      O.subscribeShell,
      "Shell stream from scratch.",
      requestFrame(3, O.subscribeShell, { requestCompletionMarker: true }),
    ),
    client(
      "request.subscribeShell.resume",
      O.subscribeShell,
      "Shell resume from a cursor, asking for `snapshot-required` over an unreplayable gap.",
      requestFrame(4, O.subscribeShell, { afterSequence: 41, httpSnapshotFallback: true }),
    ),
    client(
      "request.subscribeThread",
      O.subscribeThread,
      "Thread stream with no compact, deduped or bounded opt-ins.",
      requestFrame(5, O.subscribeThread, { threadId: F.threadId, requestCompletionMarker: true }),
    ),
    client(
      "request.subscribeThread.resume",
      O.subscribeThread,
      "Thread resume after a reconnect: events after the cursor, no snapshot.",
      requestFrame(6, O.subscribeThread, { threadId: F.threadId, afterSequence: 62 }),
    ),
    client(
      "request.dispatchCommand.sendMessage",
      O.dispatchCommand,
      "Send a user message that starts a run now.",
      requestFrame(7, O.dispatchCommand, sendMessage),
    ),
    client(
      "request.dispatchCommand.interrupt",
      O.dispatchCommand,
      "Interrupt the active run.",
      requestFrame(8, O.dispatchCommand, {
        type: "run.interrupt",
        commandId: F.commandId("interrupt-1"),
        threadId: F.threadId,
        runId: F.runId,
      }),
    ),
    client(
      "request.dispatchCommand.respondApproval",
      O.dispatchCommand,
      "Answer a pending approval.",
      requestFrame(9, O.dispatchCommand, {
        type: "runtime-request.respond",
        commandId: F.commandId("approve-1"),
        threadId: F.threadId,
        requestId: F.approvalRequestId,
        decision: "accept",
      }),
    ),
    client(
      "request.dispatchCommand.respondUserInput",
      O.dispatchCommand,
      "Answer a pending user-input request.",
      requestFrame(10, O.dispatchCommand, {
        type: "runtime-request.respond",
        commandId: F.commandId("answer-1"),
        threadId: F.threadId,
        requestId: F.approvalRequestId,
        answers: { scope: "Only the shell reducer" },
      }),
    ),
    client(
      "request.dispatchCommand.createThread",
      O.dispatchCommand,
      "Create a thread.",
      requestFrame(11, O.dispatchCommand, createThread),
    ),
    client(
      "request.getTurnItem",
      O.getTurnItem,
      "Fetch one turn item whose body the stream withheld.",
      requestFrame(12, O.getTurnItem, { threadId: F.threadId, itemId: "item-command-1" }),
    ),
    client(
      "ack",
      O.subscribeThread,
      "Acknowledges one Chunk of a stream so the server sends more.",
      encodeFrame({ _tag: "Ack", requestId: 5 }),
    ),
    client(
      "interrupt",
      O.subscribeThread,
      "Ends a stream or cancels a call.",
      encodeFrame({ _tag: "Interrupt", requestId: 5 }),
    ),
    client(
      "ping",
      null,
      "Sent every 5 seconds; any decoded frame counts as liveness.",
      encodeFrame({ _tag: "Ping" }),
    ),
    client("eof", null, "The client will send nothing more.", encodeFrame({ _tag: "Eof" })),
    client(
      "batch.ack-and-request",
      null,
      "A frame may hold a JSON array of messages; `RpcSerialization.json` decodes either form.",
      encodeFrame([
        { _tag: "Ack", requestId: 5 },
        {
          _tag: "Request",
          id: 13,
          tag: WS_METHODS.serverProbe,
          payload: encodePayload(WS_METHODS.serverProbe, {}),
          headers: [],
        },
      ]),
    ),

    // Server → client
    server("pong", null, "Answer to Ping.", encodeFrame({ _tag: "Pong" })),
    server(
      "exit.server.probe.success",
      WS_METHODS.serverProbe,
      "Unary success.",
      exitFrame(
        1,
        WS_METHODS.serverProbe,
        Exit.succeed({ serverTime: "2026-12-01T12:00:00.000Z" }),
      ),
    ),
    server(
      "chunk.subscribeShell.snapshot",
      O.subscribeShell,
      "Shell snapshot then the completion marker, in one chunk.",
      chunkFrame(3, O.subscribeShell, [
        { kind: "snapshot", snapshot: F.shellSnapshot() },
        { kind: "synchronized" },
      ]),
    ),
    server(
      "chunk.subscribeShell.deltas",
      O.subscribeShell,
      "Shell row deltas.",
      chunkFrame(3, O.subscribeShell, [
        {
          kind: "thread.updated",
          sequence: 11,
          location: "active",
          thread: F.threadShell({ status: "running", activeRunId: F.runId, latestRunId: F.runId }),
        },
        {
          kind: "thread.removed",
          sequence: 12,
          location: "active",
          threadId: F.otherThreadId,
          deleted: true,
        },
      ]),
    ),
    server(
      "chunk.subscribeShell.snapshotRequired",
      O.subscribeShell,
      "The only item of an unreplayable resume.",
      chunkFrame(4, O.subscribeShell, [{ kind: "snapshot-required" }]),
    ),
    server(
      "chunk.subscribeThread.snapshot",
      O.subscribeThread,
      "Thread snapshot then the completion marker.",
      chunkFrame(5, O.subscribeThread, [
        { kind: "snapshot", snapshotSequence: 20, projection: F.startedProjection },
        { kind: "synchronized" },
      ]),
    ),
    server(
      "chunk.subscribeThread.events",
      O.subscribeThread,
      "Streamed text and a tool call as domain events.",
      chunkFrame(5, O.subscribeThread, [
        {
          kind: "event",
          sequence: 21,
          event: F.domainEvent("turn-item.updated", F.assistantItem("Port", true, 6), 6),
        },
        {
          kind: "event",
          sequence: 22,
          event: F.domainEvent("turn-item.updated", F.commandItem("completed", 3), 3),
        },
      ]),
    ),
    server(
      "chunk.subscribeThread.unknownEvent",
      O.subscribeThread,
      "An event type this client does not know; it decodes to `unknown-event` and only advances the cursor.",
      encodeFrame({
        _tag: "Chunk",
        requestId: 5,
        values: [
          {
            kind: "event",
            sequence: 23,
            event: { type: "thread.hologram-projected", payload: {} },
          },
        ],
      }),
    ),
    server(
      "exit.dispatchCommand.success",
      O.dispatchCommand,
      "The sequence the command's events start at.",
      exitFrame(7, O.dispatchCommand, Exit.succeed({ sequence: 83 })),
    ),
    server(
      "exit.dispatchCommand.failure",
      O.dispatchCommand,
      "A typed failure from the RPC's error schema.",
      exitFrame(7, O.dispatchCommand, Exit.fail(dispatchError)),
    ),
    server(
      "exit.dispatchCommand.unauthorized",
      O.dispatchCommand,
      "The scope middleware's failure, shared by every RPC.",
      exitFrame(8, O.dispatchCommand, Exit.fail(authError)),
    ),
    server(
      "exit.getTurnItem.die",
      O.getTurnItem,
      "A defect ends one request.",
      exitFrame(12, O.getTurnItem, Exit.die(new Error("projection unavailable"))),
    ),
    server(
      "exit.subscribeThread.interrupted",
      O.subscribeThread,
      "A stream ended by Interrupt.",
      exitFrame(5, O.subscribeThread, Exit.failCause(Cause.interrupt(1))),
    ),
    server(
      "exit.subscribeThread.end",
      O.subscribeThread,
      "A stream that ended normally.",
      exitFrame(5, O.subscribeThread, Exit.void),
    ),
    server(
      "defect",
      null,
      "A socket-level defect: ends every pending request on the socket.",
      encodeFrame({ _tag: "Defect", defect: encodeDefect(new Error("protocol violation")) }),
    ),
    server(
      "batch.chunk-and-exit",
      null,
      "Two responses in one frame, as a JSON array.",
      encodeFrame([
        { _tag: "Chunk", requestId: 3, values: [{ kind: "synchronized" }] },
        { _tag: "Exit", requestId: 1, exit: encodeExit(WS_METHODS.serverProbe, Exit.succeed({})) },
      ]),
    ),

    // Phase 1 daily-agent-loop frames; request ids continue from 14.
    ...threadLifecycleFrames(),
    ...projectFrames(),
    ...agentTurnFrames(),
    ...attachmentFrames(),
    ...phaseOneServerFrames(),
  ];
}
