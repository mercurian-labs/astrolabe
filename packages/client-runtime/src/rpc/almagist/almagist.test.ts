import {
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationV2Command,
  OrchestrationV2ShellHttpSnapshot,
  type OrchestrationV2ShellStreamItem,
  type OrchestrationV2ThreadStreamItem,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { applyThreadStreamItem, initialThreadStreamState } from "../../state/threadStream.ts";
import {
  ALMAGIST_DISPATCH_COMMANDS,
  ALMAGIST_RPCS,
  buildContractManifest,
} from "./contractManifest.ts";
import { buildGoldenFrames } from "./goldenFrames.ts";
import {
  applyShellItems,
  buildReplayOracle,
  encodeShellState,
  encodeThreadState,
  type OracleScenario,
  type ShellOracleState,
} from "./replayOracle.ts";
import { decodeChunkValues, decodeExit, decodeFrame, decodePayload, decodeWith } from "./wire.ts";

type Message = { readonly _tag: string } & Record<string, unknown>;

/** Every `$ref` in `value`, without the `#/<prefix>/` part. */
function refs(value: unknown, prefix: string, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((child) => refs(child, prefix, found));
  else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key === "$ref" && typeof child === "string") found.add(child.replace(prefix, ""));
      else refs(child, prefix, found);
    }
  }
  return found;
}

/**
 * Rebuilds each expected state from the frames alone, as a native client replaying the oracle
 * does: decode with the contract codecs, then reduce.
 */
function replay(scenario: OracleScenario) {
  const tag =
    scenario.reducer === "thread"
      ? ORCHESTRATION_V2_WS_METHODS.subscribeThread
      : ORCHESTRATION_V2_WS_METHODS.subscribeShell;
  let thread = initialThreadStreamState;
  let shell: ShellOracleState = { snapshot: null, synchronized: false, snapshotRequired: false };
  return scenario.steps.map((step) => {
    if (step.transport === "http" && step.direction === "server") {
      const { projectIdentities: _, ...snapshot } = decodeWith(
        OrchestrationV2ShellHttpSnapshot,
        JSON.parse(step.frame),
      );
      shell = applyShellItems(shell, [{ kind: "snapshot", snapshot }]);
    } else if (step.transport === "ws") {
      for (const message of decodeFrame(step.frame) as ReadonlyArray<Message>) {
        if (message._tag === "Request" && message.tag === tag) {
          shell = { ...shell, synchronized: false };
        }
        if (message._tag !== "Chunk") continue;
        const items = decodeChunkValues(tag, message.values as ReadonlyArray<unknown>);
        if (scenario.reducer === "thread") {
          for (const item of items) {
            thread = applyThreadStreamItem(thread, item as OrchestrationV2ThreadStreamItem);
          }
        } else {
          shell = applyShellItems(shell, items as ReadonlyArray<OrchestrationV2ShellStreamItem>);
        }
      }
    }
    return scenario.reducer === "thread" ? encodeThreadState(thread) : encodeShellState(shell);
  });
}

describe("almagist golden frames", () => {
  const frames = buildGoldenFrames();

  it("covers every message kind with unique names", () => {
    expect(new Set(frames.map((frame) => frame.name)).size).toBe(frames.length);
    const tags = new Set(
      frames.flatMap((frame) =>
        (decodeFrame(frame.frame) as ReadonlyArray<Message>).map((m) => m._tag),
      ),
    );
    expect([...tags].toSorted()).toEqual(
      ["Ack", "Chunk", "Defect", "Eof", "Exit", "Interrupt", "Ping", "Pong", "Request"].toSorted(),
    );
  });

  it("decodes every payload, chunk and exit with its RPC's codecs", () => {
    for (const frame of frames) {
      for (const message of decodeFrame(frame.frame) as ReadonlyArray<Message>) {
        if (message._tag === "Request") {
          expect(
            () => decodePayload(message.tag as string, message.payload),
            frame.name,
          ).not.toThrow();
        } else if (message._tag === "Chunk" && frame.rpc !== null) {
          expect(
            () => decodeChunkValues(frame.rpc!, message.values as ReadonlyArray<unknown>),
            frame.name,
          ).not.toThrow();
        } else if (message._tag === "Exit" && frame.rpc !== null) {
          expect(() => decodeExit(frame.rpc!, message.exit), frame.name).not.toThrow();
        }
      }
    }
  });

  it("has a request frame for every RPC added for the Phase 1 loop", () => {
    const requested = new Set(
      frames.flatMap((frame) =>
        (decodeFrame(frame.frame) as ReadonlyArray<Message>)
          .filter((message) => message._tag === "Request")
          .map((message) => message.tag),
      ),
    );
    const added = [
      ...ALMAGIST_RPCS.projects,
      ...ALMAGIST_RPCS.agentLoop,
      ...ALMAGIST_RPCS.attachments,
    ];
    expect(added.filter((tag) => !requested.has(tag))).toEqual([]);
  });

  it("decodes an unknown thread event to a cursor-only item", () => {
    const frame = frames.find(
      (candidate) => candidate.name === "chunk.subscribeThread.unknownEvent",
    )!;
    const [message] = decodeFrame(frame.frame) as ReadonlyArray<Message>;
    expect(decodeChunkValues(frame.rpc!, message!.values as ReadonlyArray<unknown>)).toEqual([
      { kind: "unknown-event", sequence: 23, eventType: "thread.hologram-projected" },
    ]);
  });
});

describe("almagist replay oracle", () => {
  const oracle = buildReplayOracle();
  const scenario = (id: string) => oracle.scenarios.find((candidate) => candidate.id === id)!;
  const states = (id: string) =>
    scenario(id).steps.map((step) => step.expectedState as Record<string, unknown>);

  it("is deterministic", () => {
    expect(JSON.stringify(buildReplayOracle())).toBe(JSON.stringify(oracle));
  });

  it("states follow from the frames alone in every scenario", () => {
    expect(oracle.scenarios.length).toBeGreaterThanOrEqual(8);
    for (const candidate of oracle.scenarios) {
      expect(replay(candidate), candidate.id).toEqual(
        candidate.steps.map((step) => step.expectedState),
      );
    }
  });

  it("ignores duplicate and stale sequences", () => {
    const [, , running, duplicate, stale, mixed] = states("thread-duplicate-and-stale-sequences");
    expect(duplicate).toEqual(running);
    expect(stale).toEqual(running);
    expect(mixed!.sequence).toBe(43);
  });

  it("advances the cursor past unknown events without touching the projection", () => {
    const [, snapshot, unknownEvent, unknownItem, known, replayed] = states(
      "thread-unknown-event-cursor-advance",
    );
    const turnItems = (state: Record<string, unknown>) =>
      (state.projection as { turnItems: ReadonlyArray<unknown> }).turnItems;
    expect(turnItems(snapshot!)).toHaveLength(1);
    expect([unknownEvent!.sequence, unknownItem!.sequence, known!.sequence]).toEqual([51, 52, 53]);
    expect(unknownItem!.projection).toEqual(snapshot!.projection);
    expect(replayed).toEqual(known);
  });

  it("lets a lower-sequence snapshot replace a newer generation", () => {
    const steps = states("thread-snapshot-replaces-stale-generation");
    expect(steps.map((state) => state.sequence)).toEqual([0, 70, 72, 72, 65, 66]);
  });

  it("shows a question pending until the answer resolves it", () => {
    const requests = states("thread-user-input-question").map(
      (state) =>
        (state.projection as { runtimeRequests: ReadonlyArray<{ status: string }> } | null)
          ?.runtimeRequests ?? [],
    );
    expect(requests.at(2)!.map((request) => request.status)).toEqual(["pending"]);
    expect(requests.at(-1)!.map((request) => request.status)).toEqual(["resolved"]);
  });

  it("queues two messages, steers one and drains the other", () => {
    type Projection = {
      runs: ReadonlyArray<{ id: string; status: string }>;
      turnItems: ReadonlyArray<{ type: string; inputIntent?: string }>;
    };
    const steps = states("thread-queued-message-steer-drain").map(
      (state) => state.projection as Projection | null,
    );
    const queued = steps.map(
      (projection) => projection?.runs.filter((run) => run.status === "queued").length ?? 0,
    );
    expect(Math.max(...queued)).toBe(2);
    expect(queued.at(-1)).toBe(0);
    const last = steps.at(-1)!;
    expect(last.runs.map((run) => run.status)).toEqual(["completed", "cancelled", "running"]);
    expect(last.turnItems.map((item) => item.inputIntent).filter(Boolean)).toContain(
      "promoted_queued_to_steer",
    );
  });

  it("moves a sidebar row through every lifecycle action", () => {
    type Row = Record<string, unknown> & { id: string };
    type Snapshot = {
      threads: ReadonlyArray<Row>;
      projects: ReadonlyArray<Record<string, unknown>>;
    };
    const steps = states("shell-thread-and-project-lifecycle").map(
      (state) => state.snapshot as Snapshot | null,
    );
    const row = (snapshot: Snapshot | null) =>
      snapshot?.threads.find((thread) => thread.id === "thread-almagist");
    expect(steps.some((snapshot) => row(snapshot)?.pinnedAt === "2026-12-01T12:00:11.000Z")).toBe(
      true,
    );
    expect(steps.some((snapshot) => row(snapshot)?.settledOverride === "settled")).toBe(true);
    expect(steps.some((snapshot) => snapshot !== null && row(snapshot) === undefined)).toBe(true);
    const last = steps.at(-1)!;
    expect(last.threads.map((thread) => thread.id)).toEqual(["thread-almagist"]);
    expect(row(last)).toMatchObject({
      title: "Port the shell reducer",
      pinnedAt: null,
      snoozedUntil: null,
      settledOverride: "active",
      archivedAt: null,
      lastVisitedAt: "2026-12-01T12:00:17.000Z",
    });
    expect(last.projects[0]).toMatchObject({
      pinnedAt: "2026-12-01T12:00:20.000Z",
      archivedAt: "2026-12-01T12:00:21.000Z",
    });
  });

  it("falls back to the HTTP shell snapshot when a resume cannot replay", () => {
    const steps = states("shell-resume-snapshot-required-http-fallback");
    expect(steps.map((state) => state.snapshotRequired)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect((steps.at(-1)!.snapshot as { snapshotSequence: number }).snapshotSequence).toBe(56);
  });
});

describe("almagist contract manifest", () => {
  const manifest = buildContractManifest();

  it("describes every listed RPC with schemas whose references resolve", () => {
    const tags = Object.values(ALMAGIST_RPCS).flat();
    expect(Object.keys(manifest.rpc.methods)).toEqual(tags);
    for (const [tag, method] of Object.entries(manifest.rpc.methods)) {
      expect(method.payload, tag).toBeDefined();
      expect(method.error, tag).toBeDefined();
      expect("success" in method ? method.success : method.streamItem, tag).toBeDefined();
    }
    const missing = [...refs(manifest.rpc, "#/$defs/")].filter(
      (name) => !(name in manifest.rpc.$defs),
    );
    expect(missing).toEqual([]);
  });

  it("keeps only the HTTP routes a native client calls, with their components", () => {
    expect(Object.keys(manifest.http.paths)).toContain("/api/auth/websocket-ticket/{use}");
    const components = manifest.http.components.schemas;
    const missing = [...refs(manifest.http, "#/components/schemas/")].filter(
      (name) => !(name in components),
    );
    expect(missing).toEqual([]);
  });

  it("names only command types the dispatch RPC accepts", () => {
    const known = new Set(
      OrchestrationV2Command.members.map((member) => member.fields.type.literal as string),
    );
    const listed = Object.values(ALMAGIST_DISPATCH_COMMANDS).flat();
    expect(listed.filter((type) => !known.has(type))).toEqual([]);
  });

  it("numbers schemas new to the Phase 1 RPCs after every schema the first RPCs use", () => {
    const defs = manifest.rpc.$defs as Record<string, unknown>;
    const reachable = (from: unknown) => {
      const found = new Set<string>();
      const pending = [...refs(from, "#/$defs/")];
      while (pending.length > 0) {
        const name = pending.pop()!;
        if (found.has(name)) continue;
        found.add(name);
        pending.push(...refs(defs[name], "#/$defs/"));
      }
      return found;
    };
    const added = new Set<string>([
      ...ALMAGIST_RPCS.projects,
      ...ALMAGIST_RPCS.agentLoop,
      ...ALMAGIST_RPCS.attachments,
    ]);
    const first = Object.values(ALMAGIST_RPCS)
      .flat()
      .filter((tag) => !added.has(tag))
      .map((tag) => manifest.rpc.methods[tag]);
    const shared = (names: Iterable<string>) =>
      [...names]
        .filter((name) => /^Shared\d+$/.test(name))
        .map((name) => Number(name.slice("Shared".length)))
        .toSorted((a, b) => a - b);
    const frozen = shared(reachable([first, manifest.rpc.roots]));
    expect(frozen).toEqual(frozen.map((_, index) => index + 1));
    expect(
      shared(Object.keys(defs))
        .filter((n) => !frozen.includes(n))
        .every((n) => n > frozen.length),
    ).toBe(true);
  });

  it("documents the signed-URL routes and the media ticket contract", () => {
    expect(Object.keys(manifest.http.signedUrlPaths).toSorted()).toEqual([
      "/api/assets/{token}/{fileName}",
      "/api/attachments/upload/{token}",
    ]);
    expect(Object.keys(manifest.http.paths)).toContain("/api/projects/mutate");
    expect(manifest.protocol.http.mediaTickets.mint).toContain("/api/auth/websocket-ticket/media");
  });

  it("states the protocol constants and the unknown-event vocabulary", () => {
    expect(manifest.protocol.orchestrationProtocolVersion).toBe(2);
    expect(manifest.protocol.http.orchestrationProtocolHeader.name).toBe(
      "x-t3-orchestration-protocol",
    );
    expect(manifest.protocol.threadStream.knownEventTypes).toContain("turn-item.updated");
    expect(manifest.protocol.threadStream.knownTurnItemTypes).toContain("command_execution");
  });
});
