import {
  EnvironmentAuthorizationError,
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationV2DispatchCommandError,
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
  ];
}
