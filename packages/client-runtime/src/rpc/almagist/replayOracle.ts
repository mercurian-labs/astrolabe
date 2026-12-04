import {
  MessageId,
  ORCHESTRATION_PROTOCOL_HEADER,
  ORCHESTRATION_PROTOCOL_VERSION_TEXT,
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationV2ShellHttpSnapshot,
  OrchestrationV2ShellSnapshot,
  OrchestrationV2ThreadProjection,
  RunId,
  TurnItemId,
  WS_METHODS,
  type OrchestrationV2ShellStreamItem,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2ThreadStreamItem,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Exit from "effect/Exit";

import {
  applyShellStreamEvents,
  mergeShellSnapshotProjects,
  type ShellStreamEvent,
} from "../../state/shellReducer.ts";
import {
  applyThreadStreamItem,
  initialThreadStreamState,
  type ThreadStreamState,
} from "../../state/threadStream.ts";
import * as F from "./fixtures.ts";
import {
  decodeChunkValues,
  decodeFrame,
  decodeWith,
  encodeChunkValues,
  encodeWith,
  exitFrame,
  rawChunkFrame,
  requestFrame,
} from "./wire.ts";

const SUBSCRIBE_THREAD = ORCHESTRATION_V2_WS_METHODS.subscribeThread;
const SUBSCRIBE_SHELL = ORCHESTRATION_V2_WS_METHODS.subscribeShell;
const DISPATCH = ORCHESTRATION_V2_WS_METHODS.dispatchCommand;

export interface OracleStep {
  readonly direction: "client" | "server";
  readonly transport: "ws" | "http";
  readonly note: string;
  /** Exactly what crosses the wire: a WebSocket text frame, or an HTTP request line or body. */
  readonly frame: string;
  /** The reducer state after this step, JSON-encoded with the contract codecs. */
  readonly expectedState: unknown;
}

export interface OracleScenario {
  readonly id: string;
  readonly reducer: "thread" | "shell";
  readonly description: string;
  readonly steps: ReadonlyArray<OracleStep>;
}

/** A pre-encoded item no server would encode itself, such as an event type this client lacks. */
interface RawItem {
  readonly raw: unknown;
}

const isRaw = (value: unknown): value is RawItem =>
  typeof value === "object" && value !== null && "raw" in value;

/** Encodes each value alone, so raw entries keep their place in the frame. */
function chunkFrameWithRaw(requestId: number, tag: string, values: ReadonlyArray<unknown>): string {
  return rawChunkFrame(
    requestId,
    values.map((value) => (isRaw(value) ? value.raw : encodeChunkValues(tag, [value])[0])),
  );
}

/** Decodes a server frame the way the RPC client does before handing items to the reducer. */
function receivedItems(frame: string, tag: string): ReadonlyArray<unknown> {
  const [message] = decodeFrame(frame) as ReadonlyArray<{
    readonly values: ReadonlyArray<unknown>;
  }>;
  return decodeChunkValues(tag, message!.values);
}

export const encodeThreadState = (state: ThreadStreamState) => ({
  projection:
    state.projection === null
      ? null
      : encodeWith(OrchestrationV2ThreadProjection, state.projection),
  sequence: state.sequence,
  partial: state.partial,
  historyCursor: state.historyCursor,
});

class ThreadScenario {
  readonly steps: Array<OracleStep> = [];
  private state = initialThreadStreamState;
  private requestId = 0;

  subscribe(note: string, payload: Record<string, unknown> = {}) {
    this.requestId += 1;
    this.client(
      note,
      requestFrame(this.requestId, SUBSCRIBE_THREAD, { threadId: F.threadId, ...payload }),
    );
  }

  client(note: string, frame: string, transport: "ws" | "http" = "ws") {
    this.steps.push({
      direction: "client",
      transport,
      note,
      frame,
      expectedState: encodeThreadState(this.state),
    });
  }

  server(note: string, values: ReadonlyArray<OrchestrationV2ThreadStreamItem | RawItem>) {
    this.serverFrame(note, chunkFrameWithRaw(this.requestId, SUBSCRIBE_THREAD, values));
  }

  serverFrame(note: string, frame: string) {
    for (const item of receivedItems(frame, SUBSCRIBE_THREAD)) {
      this.state = applyThreadStreamItem(this.state, item as OrchestrationV2ThreadStreamItem);
    }
    this.steps.push({
      direction: "server",
      transport: "ws",
      note,
      frame,
      expectedState: encodeThreadState(this.state),
    });
  }

  /** A unary call on the same socket; its reply does not touch the thread state. */
  dispatch(note: string, command: Record<string, unknown>, sequence: number) {
    const id = 100 + this.steps.length;
    this.client(note, requestFrame(id, DISPATCH, command));
    this.steps.push({
      direction: "server",
      transport: "ws",
      note: `dispatchCommand acknowledged at sequence ${sequence}`,
      frame: exitFrame(id, DISPATCH, Exit.succeed({ sequence })),
      expectedState: encodeThreadState(this.state),
    });
  }
}

const event = (sequence: number, value: ReturnType<typeof F.domainEvent>) =>
  ({ kind: "event", sequence, event: value }) as const;

const snapshot = (
  snapshotSequence: number,
  projection = F.startedProjection,
): OrchestrationV2ThreadStreamItem => ({ kind: "snapshot", snapshotSequence, projection });

const synchronized = { kind: "synchronized" } as const;

function threadScenario(
  id: string,
  description: string,
  build: (scenario: ThreadScenario) => void,
): OracleScenario {
  F.resetEventIds();
  const scenario = new ThreadScenario();
  build(scenario);
  return { id, reducer: "thread", description, steps: scenario.steps };
}

const threadScenarios = (): ReadonlyArray<OracleScenario> => [
  threadScenario(
    "thread-snapshot-streaming-text",
    "Initial snapshot, completion marker, then streamed assistant text replaced in place until the run completes.",
    (s) => {
      s.subscribe("subscribe with no resume cursor and no opt-ins", {
        requestCompletionMarker: true,
      });
      s.server("snapshot then completion marker", [snapshot(20), synchronized]);
      s.server("first text delta", [
        event(21, F.domainEvent("turn-item.updated", F.assistantItem("Port", true, 6), 6)),
      ]);
      s.server("text grows; same item id replaces the row", [
        event(
          22,
          F.domainEvent("turn-item.updated", F.assistantItem("Porting the shell", true, 7), 7),
        ),
      ]);
      s.server("final text and run completion in one chunk", [
        event(
          23,
          F.domainEvent(
            "turn-item.updated",
            F.assistantItem("Porting the shell reducer is done.", false, 8),
            8,
          ),
        ),
        event(24, F.domainEvent("run.updated", F.run("completed", F.at(8)), 8)),
      ]);
    },
  ),
  threadScenario(
    "thread-tool-lifecycle",
    "A shell command, a file edit and a T3 MCP tool call each go running → completed.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(30), synchronized]);
      s.server("command starts", [
        event(31, F.domainEvent("turn-item.updated", F.commandItem("running", 2), 2)),
      ]);
      s.server("command finishes with exit code 0", [
        event(32, F.domainEvent("turn-item.updated", F.commandItem("completed", 3), 3)),
      ]);
      s.server("file edit lands", [
        event(33, F.domainEvent("turn-item.updated", F.fileChangeItem(3), 3)),
      ]);
      s.server("MCP tool call starts", [
        event(34, F.domainEvent("turn-item.updated", F.mcpToolItem("running", 4), 4)),
      ]);
      s.server("MCP tool call returns", [
        event(35, F.domainEvent("turn-item.updated", F.mcpToolItem("completed", 5), 5)),
      ]);
    },
  ),
  threadScenario(
    "thread-duplicate-and-stale-sequences",
    "Events at or below the cursor are ignored, alone or mixed into a chunk with new ones.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(40), synchronized]);
      s.server("command starts", [
        event(41, F.domainEvent("turn-item.updated", F.commandItem("running", 2), 2)),
      ]);
      s.server("duplicate sequence 41 with different content is ignored", [
        event(41, F.domainEvent("turn-item.updated", F.commandItem("failed", 3), 3)),
      ]);
      s.server("sequence 39, older than the snapshot, is ignored", [
        event(39, F.domainEvent("turn-item.updated", F.fileChangeItem(1), 1)),
      ]);
      s.server("a chunk of 41 (stale), 42 and 43: only 42 and 43 apply", [
        event(41, F.domainEvent("turn-item.updated", F.commandItem("failed", 3), 3)),
        event(42, F.domainEvent("turn-item.updated", F.commandItem("completed", 3), 3)),
        event(43, F.domainEvent("turn-item.updated", F.fileChangeItem(4), 4)),
      ]);
    },
  ),
  threadScenario(
    "thread-unknown-event-cursor-advance",
    "Unknown event types and unknown turn-item types decode to `unknown-event`: no state change, but the cursor advances. Unknown turn items inside a snapshot are dropped.",
    (s) => {
      s.subscribe("subscribe");
      const [encodedSnapshot] = encodeChunkValues(SUBSCRIBE_THREAD, [
        snapshot(50),
      ]) as ReadonlyArray<{
        readonly projection: { readonly turnItems: ReadonlyArray<unknown> };
      }>;
      const futureItem = {
        id: "item-future-1",
        threadId: F.threadId,
        type: "hologram",
        ordinal: 9,
        status: "completed",
      };
      s.server("snapshot whose turnItems include an unknown future item type (dropped on decode)", [
        {
          raw: {
            ...encodedSnapshot,
            projection: {
              ...encodedSnapshot!.projection,
              turnItems: [...encodedSnapshot!.projection.turnItems, futureItem],
            },
          },
        },
        synchronized,
      ]);
      s.server("unknown event type advances the cursor to 51", [
        {
          raw: {
            kind: "event",
            sequence: 51,
            event: { type: "thread.hologram-projected", payload: { brightness: 3 } },
          },
        },
      ]);
      s.server("known event type carrying an unknown turn item advances the cursor to 52", [
        {
          raw: {
            kind: "event",
            sequence: 52,
            event: { type: "turn-item.updated", payload: futureItem },
          },
        },
      ]);
      s.server("a known event at 53 applies normally", [
        event(53, F.domainEvent("turn-item.updated", F.commandItem("running", 2), 2)),
      ]);
      s.server("a replayed unknown event at 52 is ignored like any stale sequence", [
        { raw: { kind: "event", sequence: 52, event: { type: "thread.hologram-projected" } } },
      ]);
    },
  ),
  threadScenario(
    "thread-reconnect-after-sequence-resume",
    "After a dropped socket the client resubscribes with afterSequence; the server replays from its log, overlapping what the client holds.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(60), synchronized]);
      s.server("command starts", [
        event(61, F.domainEvent("turn-item.updated", F.commandItem("running", 2), 2)),
      ]);
      s.server("command finishes", [
        event(62, F.domainEvent("turn-item.updated", F.commandItem("completed", 3), 3)),
      ]);
      s.subscribe("socket dropped; a new socket resubscribes from the cursor (request id 2)", {
        afterSequence: 62,
        requestCompletionMarker: true,
      });
      s.server("replay overlaps at 62 (ignored), then new events and the completion marker", [
        event(62, F.domainEvent("turn-item.updated", F.commandItem("completed", 3), 3)),
        event(63, F.domainEvent("turn-item.updated", F.assistantItem("Tests pass.", true, 6), 6)),
        synchronized,
      ]);
      s.server("live again", [
        event(
          64,
          F.domainEvent("turn-item.updated", F.assistantItem("Tests pass. Done.", false, 7), 7),
        ),
      ]);
    },
  ),
  threadScenario(
    "thread-snapshot-replaces-stale-generation",
    "A later snapshot replaces the whole state even when its sequence is lower (a new server generation); later events apply relative to it.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(70), synchronized]);
      s.server("events 71 and 72", [
        event(71, F.domainEvent("turn-item.updated", F.commandItem("running", 2), 2)),
        event(72, F.domainEvent("turn-item.updated", F.commandItem("completed", 3), 3)),
      ]);
      s.subscribe("server restarted with a rebuilt log; the client resubscribes from scratch");
      s.server("snapshot at 65 replaces everything, though 65 < 72", [
        snapshot(
          65,
          F.threadProjection({
            runs: [F.run("completed", F.at(2))],
            turnItems: [F.userMessageItem],
          }),
        ),
        synchronized,
      ]);
      s.server("64 is stale against the new cursor; 66 applies", [
        event(64, F.domainEvent("turn-item.updated", F.fileChangeItem(1), 1)),
        event(66, F.domainEvent("turn-item.updated", F.fileChangeItem(4), 4)),
      ]);
    },
  ),
  threadScenario(
    "thread-approval-request",
    "A pending approval appears, the client answers it with dispatchCommand, and the server resolves it.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(80), synchronized]);
      s.server("runtime request pending and its approval row", [
        event(81, F.domainEvent("runtime-request.updated", F.approvalRequest("pending", 4), 4)),
        event(82, F.domainEvent("turn-item.updated", F.approvalItem("running", 4), 4)),
      ]);
      s.dispatch(
        "client approves with runtime-request.respond",
        {
          type: "runtime-request.respond",
          commandId: F.commandId("approve-1"),
          threadId: F.threadId,
          requestId: F.approvalRequestId,
          decision: "accept",
        },
        83,
      );
      s.server("request resolved and the row completes", [
        event(83, F.domainEvent("runtime-request.updated", F.approvalRequest("resolved", 5), 5)),
        event(84, F.domainEvent("turn-item.updated", F.approvalItem("completed", 5), 5)),
      ]);
    },
  ),
  threadScenario(
    "thread-run-interrupt",
    "The client interrupts a streaming run with dispatchCommand; the run and its open row settle as interrupted.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(90), synchronized]);
      s.server("assistant streaming", [
        event(
          91,
          F.domainEvent("turn-item.updated", F.assistantItem("Let me also rewr", true, 6), 6),
        ),
      ]);
      s.dispatch(
        "client interrupts the run",
        {
          type: "run.interrupt",
          commandId: F.commandId("interrupt-1"),
          threadId: F.threadId,
          runId: F.runId,
        },
        92,
      );
      s.server("run interrupted, then the open row stops", [
        event(92, F.domainEvent("run.updated", F.run("interrupted", F.at(7)), 7)),
        event(
          93,
          F.domainEvent(
            "turn-item.updated",
            { ...F.assistantItem("Let me also rewr", false, 7), status: "interrupted" },
            7,
          ),
        ),
      ]);
    },
  ),
  threadScenario(
    "thread-user-input-question",
    "An `ask_question` user-input request arrives as a pending runtime request and its timeline row; the client answers with runtime-request.respond and both clear.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(110), synchronized]);
      s.server("question pending and its row", [
        event(111, F.domainEvent("runtime-request.updated", F.questionRequest("pending", 4), 4)),
        event(112, F.domainEvent("turn-item.updated", F.questionItem("running", 4), 4)),
      ]);
      s.dispatch(
        "client answers the question",
        {
          type: "runtime-request.respond",
          commandId: F.commandId("answer-question-1"),
          threadId: F.threadId,
          requestId: F.questionRequestId,
          answers: { scope: "Shell" },
        },
        113,
      );
      s.server("request resolved with the answer and the row completes", [
        event(113, F.domainEvent("runtime-request.updated", F.questionRequest("resolved", 5), 5)),
        event(114, F.domainEvent("turn-item.updated", F.questionItem("completed", 5), 5)),
      ]);
    },
  ),
  threadScenario(
    "thread-queued-message-steer-drain",
    "Two messages queue behind the active run; the first is promoted to steer (its run cancels and the text joins the active run); when the active run completes the second starts and the queue is empty.",
    (s) => {
      const secondRunId = RunId.make("run-almagist-3");
      const secondMessageId = MessageId.make("message-user-3");
      const secondText = "Then write the OCaml tests.";
      s.subscribe("subscribe");
      s.server("snapshot with run 1 running", [snapshot(120), synchronized]);
      s.server("assistant streaming", [
        event(121, F.domainEvent("turn-item.updated", F.assistantItem("Porting", true, 6), 6)),
      ]);
      s.dispatch(
        "client queues a message (composer mode queue)",
        {
          type: "message.dispatch",
          commandId: F.commandId("queue-1"),
          threadId: F.threadId,
          messageId: F.queuedMessageId,
          text: "Keep module names short.",
          attachments: [],
          createdBy: "user",
          creationSource: "web",
          dispatchMode: { type: "queue_after_active" },
        },
        122,
      );
      s.server("queued run, its message and its row appear", [
        event(122, F.domainEvent("run.created", F.queuedRun("queued"), 3, F.queuedRunId)),
        event(
          123,
          F.domainEvent(
            "message.updated",
            F.queuedMessage("Keep module names short.", 3),
            3,
            F.queuedRunId,
          ),
        ),
        event(
          124,
          F.domainEvent(
            "turn-item.updated",
            F.queuedUserItem("Keep module names short.", "queued_turn", 3),
            3,
            F.queuedRunId,
          ),
        ),
      ]);
      s.dispatch(
        "client queues a second message",
        {
          type: "message.dispatch",
          commandId: F.commandId("queue-2"),
          threadId: F.threadId,
          messageId: secondMessageId,
          text: secondText,
          attachments: [],
          createdBy: "user",
          creationSource: "web",
          dispatchMode: { type: "queue_after_active" },
        },
        125,
      );
      s.server("second queued run and its message", [
        event(
          125,
          F.domainEvent(
            "run.created",
            F.queuedRun("queued", {
              id: secondRunId,
              ordinal: 3,
              userMessageId: secondMessageId,
              queuePosition: 2,
            }),
            4,
            secondRunId,
          ),
        ),
        event(
          126,
          F.domainEvent(
            "message.updated",
            { ...F.queuedMessage(secondText, 4), id: secondMessageId, runId: secondRunId },
            4,
            secondRunId,
          ),
        ),
      ]);
      s.dispatch(
        "client promotes the first queued message to steer",
        {
          type: "queued-message.promote-to-steer",
          commandId: F.commandId("promote-1"),
          threadId: F.threadId,
          queuedRunId: F.queuedRunId,
          targetRunId: F.runId,
        },
        127,
      );
      s.server("the queued run cancels; its message steers run 1", [
        event(
          127,
          F.domainEvent(
            "run.updated",
            F.queuedRun("cancelled", { queuePosition: null, completedAt: F.at(5) }),
            5,
            F.queuedRunId,
          ),
        ),
        event(
          128,
          F.domainEvent(
            "message.updated",
            { ...F.queuedMessage("Keep module names short.", 5), runId: F.runId },
            5,
          ),
        ),
        event(
          129,
          F.domainEvent(
            "turn-item.updated",
            {
              ...F.queuedUserItem("Keep module names short.", "promoted_queued_to_steer", 5),
              id: TurnItemId.make("item-user-2-steer"),
            },
            5,
          ),
        ),
      ]);
      s.server("run 1 finishes", [
        event(
          130,
          F.domainEvent("turn-item.updated", F.assistantItem("Ported, short names.", false, 8), 8),
        ),
        event(131, F.domainEvent("run.updated", F.run("completed", F.at(8)), 8)),
      ]);
      s.server("the queue drains: the second run starts", [
        event(
          132,
          F.domainEvent(
            "run.updated",
            F.queuedRun("running", {
              id: secondRunId,
              ordinal: 3,
              userMessageId: secondMessageId,
              queuePosition: null,
              startedAt: F.at(9),
              completedAt: null,
            }),
            9,
            secondRunId,
          ),
        ),
      ]);
    },
  ),
  threadScenario(
    "thread-plan-mode-proceed",
    "The client switches to plan mode, the agent proposes a plan, the client leaves plan mode and proceeds with a message that names the plan.",
    (s) => {
      const thread = F.threadProjection().thread;
      const implementRunId = RunId.make("run-almagist-plan");
      const implementMessageId = MessageId.make("message-user-plan");
      s.subscribe("subscribe");
      s.server("snapshot", [snapshot(140), synchronized]);
      s.dispatch(
        "client switches to plan mode",
        {
          type: "thread.interaction-mode.set",
          commandId: F.commandId("plan-on"),
          threadId: F.threadId,
          interactionMode: "plan",
        },
        141,
      );
      s.server("thread now in plan mode", [
        event(
          141,
          F.domainEvent(
            "thread.interaction-mode-updated",
            { ...thread, interactionMode: "plan", updatedAt: F.at(2) },
            2,
          ),
        ),
      ]);
      s.server("plan streams, completes, and the run ends", [
        event(142, F.domainEvent("turn-item.updated", F.proposedPlanItem(true, 6), 6)),
        event(143, F.domainEvent("turn-item.updated", F.proposedPlanItem(false, 7), 7)),
        event(144, F.domainEvent("run.updated", F.run("completed", F.at(7)), 7)),
      ]);
      s.dispatch(
        "client leaves plan mode",
        {
          type: "thread.interaction-mode.set",
          commandId: F.commandId("plan-off"),
          threadId: F.threadId,
          interactionMode: "default",
        },
        145,
      );
      s.server("thread back in default mode", [
        event(
          145,
          F.domainEvent(
            "thread.interaction-mode-updated",
            { ...thread, interactionMode: "default", updatedAt: F.at(8) },
            8,
          ),
        ),
      ]);
      s.dispatch(
        "client proceeds with the plan",
        {
          type: "message.dispatch",
          commandId: F.commandId("implement-plan"),
          threadId: F.threadId,
          messageId: implementMessageId,
          text: "Implement the plan.",
          attachments: [],
          createdBy: "user",
          creationSource: "web",
          sourcePlanRef: { threadId: F.threadId, planId: F.planId },
          dispatchMode: { type: "start_immediately" },
        },
        146,
      );
      s.server("the implementing run starts, naming the plan", [
        event(
          146,
          F.domainEvent(
            "run.created",
            F.run("running", null, {
              id: implementRunId,
              ordinal: 2,
              userMessageId: implementMessageId,
              requestedAt: F.at(9),
              startedAt: F.at(9),
              sourcePlanRef: { threadId: F.threadId, planId: F.planId },
            }),
            9,
            implementRunId,
          ),
        ),
      ]);
    },
  ),
];

export interface ShellOracleState {
  readonly snapshot: OrchestrationV2ShellSnapshot | null;
  readonly synchronized: boolean;
  readonly snapshotRequired: boolean;
}

export const encodeShellState = (state: ShellOracleState) => ({
  snapshot:
    state.snapshot === null ? null : encodeWith(OrchestrationV2ShellSnapshot, state.snapshot),
  synchronized: state.synchronized,
  snapshotRequired: state.snapshotRequired,
});

/**
 * The chunk handling of `state/shell.ts` reduced to its pure parts: deltas between two markers are
 * applied together with `applyShellStreamEvents`; a snapshot goes through
 * `mergeShellSnapshotProjects`, authoritative unless it names `resolvedRepositoryIdentityRoots`.
 */
export function applyShellItems(
  state: ShellOracleState,
  items: ReadonlyArray<OrchestrationV2ShellStreamItem>,
): ShellOracleState {
  let next = state;
  let deltas: Array<ShellStreamEvent> = [];
  const flush = () => {
    if (deltas.length > 0 && next.snapshot !== null) {
      next = { ...next, snapshot: applyShellStreamEvents(next.snapshot, deltas) };
    }
    deltas = [];
  };
  for (const item of items) {
    if (item.kind === "snapshot-required") {
      next = { ...next, snapshotRequired: true };
      continue;
    }
    if (item.kind !== "snapshot" && item.kind !== "synchronized") {
      deltas.push(item);
      continue;
    }
    flush();
    if (item.kind === "synchronized") {
      next = { ...next, synchronized: true };
      continue;
    }
    const authoritative = item.resolvedRepositoryIdentityRoots === undefined;
    next = {
      ...next,
      snapshot: mergeShellSnapshotProjects(
        next.snapshot,
        item.snapshot,
        authoritative
          ? undefined
          : { resolvedRepositoryIdentityRoots: item.resolvedRepositoryIdentityRoots },
      ),
      snapshotRequired: authoritative ? false : next.snapshotRequired,
    };
  }
  flush();
  return next;
}

class ShellScenario {
  readonly steps: Array<OracleStep> = [];
  private state: ShellOracleState = {
    snapshot: null,
    synchronized: false,
    snapshotRequired: false,
  };
  private requestId = 0;

  subscribe(note: string, payload: Record<string, unknown> = {}) {
    this.requestId += 1;
    this.state = { ...this.state, synchronized: false };
    this.push("client", "ws", note, requestFrame(this.requestId, SUBSCRIBE_SHELL, payload));
  }

  server(note: string, values: ReadonlyArray<OrchestrationV2ShellStreamItem>) {
    const frame = chunkFrameWithRaw(this.requestId, SUBSCRIBE_SHELL, values);
    this.state = applyShellItems(
      this.state,
      receivedItems(frame, SUBSCRIBE_SHELL) as ReadonlyArray<OrchestrationV2ShellStreamItem>,
    );
    this.push("server", "ws", note, frame);
  }

  /** A unary call on the same socket; only the stream's later deltas change the rows. */
  call(note: string, tag: string, payload: Record<string, unknown>, success: unknown) {
    const id = 100 + this.steps.length;
    this.push("client", "ws", note, requestFrame(id, tag, payload));
    this.push("server", "ws", `${tag} succeeded`, exitFrame(id, tag, Exit.succeed(success)));
  }

  /** The gzip HTTP fallback: an authoritative snapshot, applied like one from the socket. */
  httpSnapshot(note: string, body: OrchestrationV2ShellHttpSnapshot) {
    this.push(
      "client",
      "http",
      "GET the HTTP shell snapshot",
      `GET /api/orchestration/shell\n${ORCHESTRATION_PROTOCOL_HEADER}: ${ORCHESTRATION_PROTOCOL_VERSION_TEXT}`,
    );
    const frame = JSON.stringify(encodeWith(OrchestrationV2ShellHttpSnapshot, body));
    const { projectIdentities: _, ...decoded } = decodeWith(
      OrchestrationV2ShellHttpSnapshot,
      JSON.parse(frame),
    );
    this.state = applyShellItems(this.state, [{ kind: "snapshot", snapshot: decoded }]);
    this.push("server", "http", note, frame);
  }

  private push(
    direction: "client" | "server",
    transport: "ws" | "http",
    note: string,
    frame: string,
  ) {
    this.steps.push({
      direction,
      transport,
      note,
      frame,
      expectedState: encodeShellState(this.state),
    });
  }
}

function shellScenario(
  id: string,
  description: string,
  build: (scenario: ShellScenario) => void,
): OracleScenario {
  const scenario = new ShellScenario();
  build(scenario);
  return { id, reducer: "shell", description, steps: scenario.steps };
}

const otherThread = F.threadShell({
  id: F.otherThreadId,
  title: "Write the OCaml client",
  lineage: { rootThreadId: F.otherThreadId, parentThreadId: null, relationshipToParent: null },
});

const shellScenarios = (): ReadonlyArray<OracleScenario> => [
  shellScenario(
    "shell-snapshot-and-deltas",
    "Snapshot, completion marker, then project and thread rows added, changed and deleted.",
    (s) => {
      s.subscribe("subscribe with the completion marker", { requestCompletionMarker: true });
      s.server("snapshot then completion marker", [
        { kind: "snapshot", snapshot: F.shellSnapshot() },
        { kind: "synchronized" },
      ]);
      s.server("project renamed, a thread added, the first thread starts running", [
        {
          kind: "project.updated",
          sequence: 11,
          project: { ...F.project, title: "Almagist core" },
        },
        { kind: "thread.updated", sequence: 12, location: "active", thread: otherThread },
        {
          kind: "thread.updated",
          sequence: 13,
          location: "active",
          thread: F.threadShell({
            status: "running",
            activeRunId: F.runId,
            latestRunId: F.runId,
            updatedAt: F.at(5),
          }),
        },
      ]);
      s.server("the added thread is deleted", [
        {
          kind: "thread.removed",
          sequence: 14,
          location: "active",
          threadId: F.otherThreadId,
          deleted: true,
        },
      ]);
    },
  ),
  shellScenario(
    "shell-duplicate-and-stale",
    "Deltas at or below the snapshot cursor, and repeats inside a chunk, are ignored.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot at 20", [
        { kind: "snapshot", snapshot: F.shellSnapshot({ snapshotSequence: 20 }) },
        { kind: "synchronized" },
      ]);
      s.server("18 and 20 are stale; 21 applies; a repeated 21 is ignored; 22 applies", [
        { kind: "project.updated", sequence: 18, project: { ...F.project, title: "Stale 18" } },
        { kind: "project.updated", sequence: 20, project: { ...F.project, title: "Stale 20" } },
        { kind: "project.updated", sequence: 21, project: { ...F.project, title: "Fresh 21" } },
        { kind: "project.updated", sequence: 21, project: { ...F.project, title: "Repeat 21" } },
        { kind: "thread.updated", sequence: 22, location: "active", thread: otherThread },
      ]);
    },
  ),
  shellScenario(
    "shell-partial-rows-and-enrichment",
    "An enrichment snapshot fills repository identity without resetting rows; a delta with a null identity keeps it; an archive-located update removes the row.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot with an unresolved repository identity", [
        {
          kind: "snapshot",
          snapshot: F.shellSnapshot({
            snapshotSequence: 30,
            threads: [F.threadShell(), otherThread],
          }),
        },
        { kind: "synchronized" },
      ]);
      s.server("enrichment snapshot resolves the project's root", [
        {
          kind: "snapshot",
          snapshot: F.shellSnapshot({
            snapshotSequence: 30,
            projects: [{ ...F.project, repositoryIdentity: F.repositoryIdentity }],
          }),
          resolvedRepositoryIdentityRoots: [F.project.workspaceRoot],
        },
      ]);
      s.server("a project delta with a null identity keeps the resolved one", [
        {
          kind: "project.updated",
          sequence: 31,
          project: { ...F.project, title: "Renamed", repositoryIdentity: null },
        },
      ]);
      s.server("an archive-located update removes the thread from the active rows", [
        {
          kind: "thread.updated",
          sequence: 32,
          location: "archive",
          thread: { ...otherThread, archivedAt: F.at(9) },
        },
      ]);
    },
  ),
  shellScenario(
    "shell-resume-snapshot-required-http-fallback",
    "A resume the server cannot replay answers `snapshot-required`; the client loads the HTTP snapshot and resubscribes from its cursor.",
    (s) => {
      s.subscribe("subscribe");
      s.server("snapshot at 40", [
        { kind: "snapshot", snapshot: F.shellSnapshot({ snapshotSequence: 40 }) },
        { kind: "synchronized" },
      ]);
      s.server("delta 41", [
        {
          kind: "thread.updated",
          sequence: 41,
          location: "active",
          thread: F.threadShell({ title: "Renamed thread" }),
        },
      ]);
      s.subscribe("socket dropped; resume from 41 asking for the HTTP fallback", {
        afterSequence: 41,
        httpSnapshotFallback: true,
      });
      s.server("the server's log no longer reaches 41", [{ kind: "snapshot-required" }]);
      s.httpSnapshot("HTTP snapshot at 55 replaces the rows", {
        ...F.shellSnapshot({
          snapshotSequence: 55,
          threads: [F.threadShell({ title: "Renamed thread" }), otherThread],
        }),
        projectIdentities: "identities-55",
      });
      s.subscribe("resubscribe from the HTTP snapshot's cursor", {
        afterSequence: 55,
        httpSnapshotFallback: true,
        knownProjectIdentities: "identities-55",
      });
      s.server("replay from 55 then the completion marker", [
        { kind: "thread.removed", sequence: 56, location: "active", threadId: F.otherThreadId },
        { kind: "synchronized" },
      ]);
    },
  ),
  shellScenario(
    "shell-thread-and-project-lifecycle",
    "Each sidebar action is a unary call; the row changes only when the stream's delta arrives: rename, pin, unpin, snooze, unsnooze, settle, unsettle, mark unread, visit, archive, unarchive, delete, then project pin and archive.",
    (s) => {
      let row: OrchestrationV2ThreadShell = F.threadShell({
        status: "completed",
        latestRunId: F.runId,
        latestRunCompletedAt: F.at(8),
        lastVisitedAt: F.at(9),
        updatedAt: F.at(8),
      });
      let project = F.project;
      let sequence = 100;
      const dispatch = (name: string, command: Record<string, unknown>) =>
        s.call(
          `client sends ${command.type}`,
          ORCHESTRATION_V2_WS_METHODS.dispatchCommand,
          { commandId: F.commandId(name), threadId: F.threadId, ...command },
          { sequence: sequence + 1 },
        );
      const delta = (
        note: string,
        changes: Partial<OrchestrationV2ThreadShell>,
        location: "active" | "archive" = "active",
      ) => {
        sequence += 1;
        row = { ...row, ...changes };
        s.server(note, [{ kind: "thread.updated", sequence, location, thread: row }]);
      };
      const mutateProject = (
        name: string,
        payload: Record<string, unknown>,
        changes: Partial<typeof project>,
      ) => {
        project = { ...project, ...changes };
        s.call(
          `client sends projects.mutate ${name}`,
          WS_METHODS.projectsMutate,
          {
            type: "project.update",
            commandId: F.commandId(name),
            projectId: F.projectId,
            ...payload,
          },
          { ...project, deletedAt: null },
        );
        sequence += 1;
        s.server(`project ${name}`, [{ kind: "project.updated", sequence, project }]);
      };

      s.subscribe("subscribe with the completion marker", { requestCompletionMarker: true });
      s.server("snapshot with a finished thread and another thread", [
        {
          kind: "snapshot",
          snapshot: F.shellSnapshot({ snapshotSequence: sequence, threads: [row, otherThread] }),
        },
        { kind: "synchronized" },
      ]);
      dispatch("rename", { type: "thread.metadata.update", title: "Port the shell reducer" });
      delta("renamed", { title: "Port the shell reducer", updatedAt: F.at(10) });
      dispatch("pin", { type: "thread.pin" });
      delta("pinned", { pinnedAt: F.at(11), updatedAt: F.at(11) });
      dispatch("unpin", { type: "thread.unpin" });
      delta("unpinned", { pinnedAt: null, pinOrderKey: null, updatedAt: F.at(12) });
      dispatch("snooze", { type: "thread.snooze", snoozedUntil: "2026-12-02T09:00:00.000Z" });
      delta("snoozed", {
        snoozedUntil: DateTime.makeUnsafe("2026-12-02T09:00:00.000Z"),
        snoozedAt: F.at(13),
        updatedAt: F.at(13),
      });
      dispatch("unsnooze", { type: "thread.unsnooze", reason: "user" });
      delta("woken", { snoozedUntil: null, snoozedAt: null, updatedAt: F.at(14) });
      dispatch("settle", { type: "thread.settle" });
      delta("settled", {
        settledOverride: "settled",
        settledAt: F.at(15),
        unsettledAt: null,
        updatedAt: F.at(15),
      });
      dispatch("unsettle", { type: "thread.unsettle", reason: "user" });
      delta("back in Active", {
        settledOverride: "active",
        settledAt: null,
        unsettledAt: F.at(16),
        updatedAt: F.at(16),
      });
      dispatch("mark-unread", { type: "thread.mark-unread" });
      delta("unread: the visit mark moves to just before the latest run completed", {
        lastVisitedAt: DateTime.subtract(F.at(8), { milliseconds: 1 }),
      });
      dispatch("visit", {
        type: "thread.visit",
        visitedAt: "2026-12-01T12:00:17.000Z",
        opened: true,
      });
      delta("read again", { lastVisitedAt: F.at(17) });
      dispatch("archive", { type: "thread.archive" });
      delta("archived: the row leaves the active list", { archivedAt: F.at(18) }, "archive");
      dispatch("unarchive", { type: "thread.unarchive" });
      delta("unarchived: the row returns", { archivedAt: null, updatedAt: F.at(19) });
      s.call(
        "client deletes the other thread",
        ORCHESTRATION_V2_WS_METHODS.dispatchCommand,
        { type: "thread.delete", commandId: F.commandId("delete"), threadId: F.otherThreadId },
        { sequence: sequence + 1 },
      );
      sequence += 1;
      s.server("deleted", [
        {
          kind: "thread.removed",
          sequence,
          location: "active",
          threadId: F.otherThreadId,
          deleted: true,
        },
      ]);
      mutateProject(
        "pinned",
        { pinned: true },
        { pinnedAt: "2026-12-01T12:00:20.000Z", updatedAt: "2026-12-01T12:00:20.000Z" },
      );
      mutateProject(
        "archived",
        { archived: true },
        { archivedAt: "2026-12-01T12:00:21.000Z", updatedAt: "2026-12-01T12:00:21.000Z" },
      );
    },
  ),
];

export interface ReplayOracle {
  readonly formatVersion: 1;
  readonly reducers: Readonly<Record<"thread" | "shell", string>>;
  readonly stateEncoding: Readonly<Record<"thread" | "shell", string>>;
  readonly scenarios: ReadonlyArray<OracleScenario>;
}

export function buildReplayOracle(): ReplayOracle {
  return {
    formatVersion: 1,
    reducers: {
      thread:
        "packages/client-runtime/src/state/threadStream.ts applyThreadStreamItem (projection events via state/orchestrationV2Projection.ts)",
      shell:
        "packages/client-runtime/src/state/shellReducer.ts applyShellStreamEvents + mergeShellSnapshotProjects, batched as state/shell.ts does",
    },
    stateEncoding: {
      thread:
        "{ projection: OrchestrationV2ThreadProjection JSON | null, sequence, partial, historyCursor }",
      shell:
        "{ snapshot: OrchestrationV2ShellSnapshot JSON | null, synchronized, snapshotRequired }",
    },
    scenarios: [...threadScenarios(), ...shellScenarios()],
  };
}
