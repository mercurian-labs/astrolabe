// @effect-diagnostics nodeBuiltinImport:off -- Reserves a free loopback port for the server under test.
import * as NodeNet from "node:net";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { WebSocket } from "@effect/platform-node/NodeWS";
import { assert, it } from "@effect/vitest";
import {
  AuthAccessTokenResult,
  AuthAccessTokenType,
  AuthEnvironmentBootstrapTokenType,
  AuthTokenExchangeGrantType,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  WS_METHODS,
  WsRpcGroup,
} from "@t3tools/contracts";
import * as NetService from "@t3tools/shared/Net";
import * as Cause from "effect/Cause";
import * as Console from "effect/Console";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest } from "effect/http";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { Rpc, type RpcGroup, RpcSchema } from "effect/rpc";

import * as ServerConfig from "./config.ts";
import { BUILT_IN_DRIVERS } from "./provider/builtInDrivers.ts";
import { runServer } from "./server.ts";

// Phases 2-4 of the native (OCaml) client, against the whole server as `almagist serve` runs it:
// terminals, git status, file search, project docs, the code index, scheduled tasks and change
// groups, each over a real /ws socket carrying the raw JSON frames that client writes.

const layerRuntime = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layer,
  NetService.layer,
  FetchHttpClient.layer,
);

const JsonText = Schema.fromJsonString(Schema.Unknown);
const encodeJsonText = Schema.encodeSync(JsonText);
const decodeJsonText = Schema.decodeUnknownSync(JsonText);
const decodeTokenResult = Schema.decodeUnknownEffect(AuthAccessTokenResult);
const decodeTicket = Schema.decodeUnknownEffect(Schema.Struct({ ticket: Schema.String }));

const reservePort = Effect.callback<number>((resume) => {
  const probe = NodeNet.createServer();
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address();
    const port = typeof address === "object" && address ? address.port : 0;
    probe.close(() => resume(Effect.succeed(port)));
  });
});

/** Boots `runServer` and resolves with its startup pairing credential, read from the line it prints. */
const bootServer = Effect.fn("test.bootServer")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const baseDir = yield* fs.realPath(
    yield* fs.makeTempDirectoryScoped({ prefix: "almagist-native-parity-p2-" }),
  );
  const workspace = path.join(baseDir, "workspace");
  yield* fs.makeDirectory(workspace, { recursive: true });
  const base = yield* ServerConfig.ServerConfig.pipe(
    Effect.provide(ServerConfig.layerTest(workspace, baseDir)),
  );
  // No provider probes, update checks or tunnels: the server never leaves loopback. Scheduled
  // tasks need one enabled instance; Codex points at a binary that does not exist.
  const providerInstances = {
    ...Object.fromEntries(
      BUILT_IN_DRIVERS.map((driver) => [
        driver.driverKind,
        { driver: driver.driverKind, enabled: false },
      ]),
    ),
    codex: {
      driver: "codex",
      enabled: true,
      config: { setupMode: "existing", binaryPath: path.join(baseDir, "missing-codex") },
    },
  };
  yield* fs.writeFileString(
    base.settingsPath,
    encodeJsonText({
      enableProviderUpdateChecks: false,
      enablePreviewTunnel: false,
      providerInstances,
    }),
  );
  const port = yield* reservePort;
  const config = ServerConfig.make({ ...base, port, host: "127.0.0.1", noBrowser: true });

  const announced = yield* Deferred.make<string>();
  const console = yield* Console.Console;
  const captureConsole: Console.Console = {
    ...console,
    log: (...args: ReadonlyArray<unknown>) => {
      const match = /pairingUrl:\s*(\S+)/.exec(args.map(String).join(" "));
      if (match?.[1]) Deferred.doneUnsafe(announced, Effect.succeed(match[1]));
    },
  };
  const server = yield* runServer.pipe(
    Effect.provideService(ServerConfig.ServerConfig, config),
    Effect.provideService(Console.Console, captureConsole),
    Effect.forkScoped,
  );
  const pairingUrl = yield* Effect.raceFirst(
    Deferred.await(announced),
    Fiber.await(server).pipe(Effect.flatMap((exit) => Effect.die(exit))),
  );
  const credential = new URLSearchParams(new URL(pairingUrl).hash.slice(1)).get("token");
  assert.ok(credential, `pairing URL carries a token: ${pairingUrl}`);
  return { origin: `http://127.0.0.1:${port}`, credential, baseDir };
});
type LiveServer = Effect.Success<ReturnType<typeof bootServer>>;

const send = (request: HttpClientRequest.HttpClientRequest) =>
  HttpClient.execute(request).pipe(Effect.orDie);

/** A Bearer session from the startup credential, then an rpc ticket for /ws. */
const mintRpcTicket = Effect.fn("test.mintRpcTicket")(function* (server: LiveServer) {
  const exchanged = yield* send(
    HttpClientRequest.post(`${server.origin}/oauth/token`).pipe(
      HttpClientRequest.bodyUrlParams({
        grant_type: AuthTokenExchangeGrantType,
        subject_token: server.credential,
        subject_token_type: AuthEnvironmentBootstrapTokenType,
        requested_token_type: AuthAccessTokenType,
        client_label: "Almagist Native",
        client_device_type: "desktop",
        client_os: "macOS",
      }),
    ),
  );
  assert.equal(exchanged.status, 200);
  const token = (yield* decodeTokenResult(yield* exchanged.json)).access_token;
  const minted = yield* send(
    HttpClientRequest.post(`${server.origin}/api/auth/websocket-ticket/rpc`).pipe(
      HttpClientRequest.setHeader("authorization", `Bearer ${token}`),
    ),
  );
  assert.equal(minted.status, 200);
  return (yield* decodeTicket(yield* minted.json)).ticket;
});

type WsRpcs = RpcGroup.Rpcs<typeof WsRpcGroup>;
type WsTag = WsRpcs["_tag"];
type WsSuccess<Tag extends WsTag> = Rpc.Success<Rpc.ExtractTag<WsRpcs, Tag>>;
type WsStreamItem<Tag extends WsTag> = Rpc.SuccessChunk<Rpc.ExtractTag<WsRpcs, Tag>>;
// The group's typed middleware set is not assignable to the erased one; the runtime objects are.
const wsRpcs = WsRpcGroup.requests as unknown as ReadonlyMap<string, Rpc.AnyWithProps>;

// Contract schemas need no services to decode, so their service channels are erased.
const jsonDecoder = <A>(schema: Schema.Top) =>
  Schema.decodeUnknownEffect(Schema.toCodecJson(schema as unknown as Schema.Codec<A, unknown>));

const rpcOf = (tag: string) => {
  const rpc = wsRpcs.get(tag);
  assert.ok(rpc, `contract has ${tag}`);
  return rpc;
};

/**
 * A /ws client speaking the wire as the contract manifest documents it: one JSON message per text
 * frame, client-chosen request ids, an Exit per call, an Ack per applied Chunk. Exits and chunks
 * decode through each RPC's own schemas.
 */
const openRpcSocket = Effect.fn("test.openRpcSocket")(function* (server: LiveServer) {
  const url = new URL("/ws", server.origin.replace(/^http/u, "ws"));
  url.searchParams.set(ORCHESTRATION_PROTOCOL_QUERY_PARAM, String(ORCHESTRATION_PROTOCOL_VERSION));
  url.searchParams.set("wsTicket", yield* mintRpcTicket(server));
  const exits = new Map<string, Deferred.Deferred<unknown>>();
  const chunks = new Map<string, Queue.Queue<ReadonlyArray<unknown>>>();
  const socket = yield* Effect.acquireRelease(
    Effect.sync(() => new WebSocket(url)),
    (socket) => Effect.sync(() => socket.terminate()),
  );
  const sendFrame = (frame: object) => socket.send(encodeJsonText(frame));
  socket.on("message", (data) => {
    const decoded = decodeJsonText(String(data));
    for (const message of Array.isArray(decoded) ? decoded : [decoded]) {
      const frame = message as {
        readonly _tag?: string;
        readonly requestId?: unknown;
        readonly exit?: unknown;
        readonly values?: ReadonlyArray<unknown>;
      };
      const requestId = String(frame.requestId);
      const exit = frame._tag === "Exit" ? exits.get(requestId) : undefined;
      if (exit) Deferred.doneUnsafe(exit, Effect.succeed(frame.exit));
      const stream = frame._tag === "Chunk" ? chunks.get(requestId) : undefined;
      if (stream && frame.values) {
        Queue.offerUnsafe(stream, frame.values);
        sendFrame({ _tag: "Ack", requestId });
      }
    }
  });
  yield* Effect.callback<void>((resume) => {
    socket.once("open", () => resume(Effect.void));
    socket.once("error", (cause) => resume(Effect.die(cause)));
  });

  let nextId = 0;
  const call = Effect.fn("test.rpcCall")(function* <Tag extends WsTag>(tag: Tag, payload: object) {
    const rpc = rpcOf(tag);
    nextId += 1;
    const id = String(nextId);
    const exit = yield* Deferred.make<unknown>();
    exits.set(id, exit);
    sendFrame({ _tag: "Request", id, tag, payload, headers: [] });
    const decodeExit = jsonDecoder<Exit.Exit<unknown, unknown>>(Rpc.exitSchema(rpc));
    const decoded = yield* decodeExit(yield* Deferred.await(exit)).pipe(Effect.orDie);
    if (Exit.isFailure(decoded)) return yield* Effect.die(Cause.squash(decoded.cause));
    return decoded.value as WsSuccess<Tag>;
  });

  /** Opens a stream; `next` takes one decoded item, `until` takes items up to the first match. */
  const subscribe = Effect.fn("test.rpcSubscribe")(function* <Tag extends WsTag>(
    tag: Tag,
    payload: object,
  ) {
    const success = rpcOf(tag).successSchema;
    assert.ok(RpcSchema.isStreamSchema(success), `${tag} streams`);
    const decodeItem = jsonDecoder<WsStreamItem<Tag>>(success.success);
    const queue = yield* Queue.unbounded<ReadonlyArray<unknown>>();
    nextId += 1;
    const id = String(nextId);
    chunks.set(id, queue);
    yield* Effect.acquireRelease(
      Effect.sync(() => sendFrame({ _tag: "Request", id, tag, payload, headers: [] })),
      () => Effect.sync(() => sendFrame({ _tag: "Interrupt", requestId: id })),
    );
    const pending: Array<WsStreamItem<Tag>> = [];
    const next: Effect.Effect<WsStreamItem<Tag>> = Effect.suspend(() => {
      const item = pending.shift();
      if (item !== undefined) return Effect.succeed(item);
      return Queue.take(queue).pipe(
        Effect.flatMap((values) => Effect.forEach(values, (value) => decodeItem(value))),
        Effect.orDie,
        Effect.flatMap((items) => {
          pending.push(...items);
          return next;
        }),
      );
    });
    const until = Effect.fn("test.rpcUntil")(function* (
      matches: (item: WsStreamItem<Tag>) => boolean,
    ) {
      const seen: Array<WsStreamItem<Tag>> = [];
      while (true) {
        const item = yield* next;
        seen.push(item);
        if (matches(item)) return seen;
      }
    });
    return { next, until };
  });
  return { call, subscribe };
});

const git = Effect.fn("test.git")(function* (cwd: string, ...args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* spawner.string(
    ChildProcess.make("git", ["-c", "user.name=Walk", "-c", "user.email=walk@test", ...args], {
      cwd,
    }),
  );
});

/** A committed repository on `main` under the server's temp home. */
const makeRepo = Effect.fn("test.makeRepo")(function* (
  server: LiveServer,
  name: string,
  files: Readonly<Record<string, string>>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.join(server.baseDir, "repos", name);
  yield* fs.makeDirectory(root, { recursive: true });
  yield* git(root, "init", "--quiet", "--initial-branch=main");
  for (const [file, contents] of Object.entries(files)) {
    yield* fs.makeDirectory(path.dirname(path.join(root, file)), { recursive: true });
    yield* fs.writeFileString(path.join(root, file), contents);
  }
  yield* git(root, "add", ".");
  yield* git(root, "commit", "--quiet", "-m", "Sources");
  return root;
});

type RpcSocket = Effect.Success<ReturnType<typeof openRpcSocket>>;

const registerProject = (socket: RpcSocket, projectId: string, title: string, root: string) =>
  socket.call(WS_METHODS.projectsMutate, {
    commandId: `command-create-${projectId}`,
    projectId,
    type: "project.create",
    title,
    workspaceRoot: root,
  });

it.live("drives a persistent PTY through open, write, resize, clear and close", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const server = yield* bootServer();
    const socket = yield* openRpcSocket(server);
    const cwd = path.join(server.baseDir, "workspace");
    const target = { threadId: "thread-loupe-pty", terminalId: "term-1" };

    const opened = yield* socket.call(WS_METHODS.terminalOpen, {
      ...target,
      cwd,
      cols: 100,
      rows: 30,
      // A plain POSIX shell, so the developer's rc files never shape the output.
      env: { T3CODE_TERMINAL_SHELL: "/bin/sh" },
    });
    assert.equal(opened.status, "running");
    assert.equal(opened.cwd, cwd);
    assert.deepEqual([opened.cols, opened.rows], [100, 30]);
    assert.ok(opened.pid);

    const events = yield* socket.subscribe(WS_METHODS.terminalAttach, target);
    const first = yield* events.next;
    assert.equal(first.type, "snapshot");
    assert.equal(first.type === "snapshot" && first.snapshot.pid, opened.pid);

    // The shell holds a FIFO's only write end, so its reader sees EOF exactly when the shell and
    // every process that inherited the descriptor have exited: no leaked shell, no sleep.
    const fifo = path.join(server.baseDir, "pty-alive.fifo");
    yield* spawner.string(ChildProcess.make("mkfifo", [fifo]));
    const shellGone = yield* spawner
      .exitCode(ChildProcess.make("cat", [fifo]))
      .pipe(Effect.forkScoped);

    yield* socket.call(WS_METHODS.terminalWrite, {
      ...target,
      data: `exec 9>'${fifo}'\necho LOUPE_PTY_OK\n`,
    });
    let output = "";
    yield* events.until((event) => {
      if (event.type === "output") output += event.data;
      // The echoed command line has `echo ` before the marker; the command's output does not.
      return /(?<!echo )LOUPE_PTY_OK\r?\n/u.test(output);
    });

    yield* socket.call(WS_METHODS.terminalResize, { ...target, cols: 120, rows: 40 });
    const resized = yield* events.until((event) => event.type === "activity" && event.cols === 120);
    const activity = resized.at(-1);
    assert.deepEqual(activity?.type === "activity" && [activity.cols, activity.rows], [120, 40]);

    yield* socket.call(WS_METHODS.terminalClear, target);
    yield* events.until((event) => event.type === "cleared");

    const metadata = yield* socket.subscribe(WS_METHODS.subscribeTerminalMetadata, {});
    const listed = yield* metadata.next;
    assert.equal(listed.type, "snapshot");
    assert.deepEqual(
      listed.type === "snapshot" &&
        listed.terminals.map((terminal) => [terminal.terminalId, terminal.status, terminal.pid]),
      [[target.terminalId, "running", opened.pid]],
    );

    yield* socket.call(WS_METHODS.terminalClose, { ...target, deleteHistory: true });
    yield* events.until((event) => event.type === "closed");
    yield* metadata.until((event) => event.type === "remove");
    assert.equal(yield* Fiber.join(shellGone), 0);

    const after = yield* socket.subscribe(WS_METHODS.subscribeTerminalMetadata, {});
    const remaining = yield* after.next;
    assert.deepEqual(remaining.type === "snapshot" && remaining.terminals, []);
    yield* fs.remove(fifo);
  }).pipe(Effect.scoped, Effect.provide(layerRuntime)),
);

it.live("streams a repository's branch and dirty files and searches its entries", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const server = yield* bootServer();
    const socket = yield* openRpcSocket(server);
    const root = yield* makeRepo(server, "shell", {
      "src/reducer.ml": "let apply state _ = state\n",
      "src/replay.ml": "let replay = Reducer.apply\n",
      "README.md": "# Shell\n",
    });
    yield* fs.writeFileString(
      path.join(root, "src/reducer.ml"),
      "let apply state item = item :: state\n",
    );
    yield* registerProject(socket, "project-loupe-vcs", "Shell", root);

    const status = yield* socket.subscribe(WS_METHODS.subscribeVcsStatus, { cwd: root });
    const snapshot = yield* status.next;
    assert.equal(snapshot._tag, "snapshot");
    const local = snapshot._tag === "snapshot" ? snapshot.local : null;
    assert.equal(local?.isRepo, true);
    assert.equal(local?.refName, "main");
    assert.equal(local?.hasWorkingTreeChanges, true);
    assert.deepEqual(local?.workingTree, {
      rootPath: root,
      files: [{ path: "src/reducer.ml", insertions: 1, deletions: 1 }],
      insertions: 1,
      deletions: 1,
    });

    const refs = yield* socket.call(WS_METHODS.vcsListRefs, { cwd: root });
    assert.equal(refs.isRepo, true);
    assert.deepEqual(
      refs.refs.map((ref) => [ref.name, ref.current]),
      [["main", true]],
    );

    yield* socket.call(WS_METHODS.vcsCreateRef, {
      cwd: root,
      refName: "loupe/parity",
      switchRef: true,
    });
    const refreshed = yield* socket.call(WS_METHODS.vcsRefreshStatus, { cwd: root });
    assert.equal(refreshed.refName, "loupe/parity");
    yield* status.until(
      (event) => event._tag !== "remoteUpdated" && event.local.refName === "loupe/parity",
    );

    const entries = yield* socket.call(WS_METHODS.projectsSearchEntries, {
      cwd: root,
      query: "reducer",
      limit: 20,
    });
    assert.deepEqual(entries, {
      entries: [{ path: "src/reducer.ml", kind: "file" }],
      truncated: false,
    });
    const folders = yield* socket.call(WS_METHODS.projectsSearchEntries, {
      cwd: root,
      query: "src",
      limit: 20,
      kind: "directory",
    });
    assert.deepEqual(folders, { entries: [{ path: "src", kind: "directory" }], truncated: false });
  }).pipe(Effect.scoped, Effect.provide(layerRuntime)),
);

it.live("reads project docs, indexes OCaml and TypeScript, and edits scheduled tasks", () =>
  Effect.gen(function* () {
    const server = yield* bootServer();
    const socket = yield* openRpcSocket(server);
    const projectId = "project-loupe-docs";
    const root = yield* makeRepo(server, "almagist", {
      "docs/Plan.md": "# Plan\n\nPort the [[Reducer]] first.\n",
      "docs/Reducer.md": "# Reducer\n\nApplies shell items.\n",
      "ocaml/dune": "(library (name shell))\n",
      "ocaml/reducer.ml": "let apply state item = item :: state\n",
      "ocaml/view.ml": "let draw state = Reducer.apply state 1\n",
      "web/reducer.ts": "export const apply = (state: number) => state + 1;\n",
      "web/shell.ts": 'import { apply } from "./reducer.ts";\nexport const run = apply(1);\n',
    });
    // A repository's first index is opportunistic work: it waits for a visible, focused client,
    // and the server re-reads that once a minute. The lease outlives that check.
    yield* socket.call(WS_METHODS.serverReportClientActivity, {
      clientId: "almagist-native-parity",
      clientKind: "desktop-renderer",
      visible: true,
      focused: true,
      recentlyInteracted: true,
      appState: "active",
      scopes: [],
      ttlMs: 120_000,
      observedAt: DateTime.formatIso(yield* DateTime.now),
    });
    const indexed = yield* socket.subscribe(WS_METHODS.codeIndexSubscribe, {});
    yield* registerProject(socket, projectId, "Almagist", root);

    // Project docs: every project folder is a wiki of its notes.
    const { wikis } = yield* socket.call(WS_METHODS.wikiList, {});
    const wiki = wikis.find((summary) => summary.projectId === projectId);
    assert.ok(wiki, "the project's folder is listed as a wiki");
    assert.equal(wiki.root, root);
    const docPaths = yield* socket.call(WS_METHODS.projectRootsDocPaths, {
      projectId,
      rootKey: wiki.rootKey,
    });
    assert.deepEqual(docPaths.paths.toSorted(), ["docs/Plan.md", "docs/Reducer.md"]);
    const index = yield* socket.call(WS_METHODS.wikiIndex, { wikiId: wiki.wikiId });
    assert.deepEqual(
      index.notes.map((note) => [note.file, note.outgoing, note.incoming]).toSorted(),
      [
        ["docs/Plan.md", 1, 0],
        ["docs/Reducer.md", 0, 1],
      ],
    );
    const note = yield* socket.call(WS_METHODS.wikiReadNote, {
      wikiId: wiki.wikiId,
      name: "docs/Plan.md",
    });
    assert.equal(note.exists, true);
    assert.equal(note.source, "# Plan\n\nPort the [[Reducer]] first.\n");
    assert.deepEqual(note.outgoing, ["Reducer"]);

    // Scheduled tasks: create disabled, enable, disable, delete; the list stream follows each.
    const tasks = yield* socket.subscribe(WS_METHODS.scheduledTasksSubscribe, {});
    assert.deepEqual((yield* tasks.next).tasks, []);
    const created = yield* socket.call(WS_METHODS.scheduledTasksUpsert, {
      title: "Nightly parity",
      prompt: "Run the Loupe parity suite.",
      enabled: false,
      schedule: { type: "fixed_time", timeOfDay: "03:30" },
      projectId,
      workspaceStrategy: { type: "root" },
      modelSelection: { instanceId: "codex", model: "gpt-5.4" },
      runtimeMode: "full-access",
      interactionMode: "default",
    });
    const taskId = created.task.id;
    assert.deepEqual(
      [created.task.title, created.task.enabled, created.task.projectId, created.task.nextRunAt],
      ["Nightly parity", false, projectId, null],
    );
    yield* tasks.until((list) => list.tasks.some((task) => task.id === taskId));

    const enabled = yield* socket.call(WS_METHODS.scheduledTasksSetEnabled, {
      id: taskId,
      enabled: true,
    });
    assert.equal(enabled.task.enabled, true);
    assert.ok(enabled.task.nextRunAt, "an enabled task has a next run");
    yield* tasks.until((list) => list.tasks.some((task) => task.id === taskId && task.enabled));
    const disabled = yield* socket.call(WS_METHODS.scheduledTasksSetEnabled, {
      id: taskId,
      enabled: false,
    });
    assert.equal(disabled.task.enabled, false);

    assert.deepEqual(yield* socket.call(WS_METHODS.scheduledTasksDelete, { id: taskId }), {
      id: taskId,
    });
    yield* tasks.until((list) => list.tasks.length === 0);

    // Change groups: no decisions and no thread branches on a fresh environment.
    assert.deepEqual(yield* socket.call(WS_METHODS.changeGroupsList, {}), {
      decisions: [],
      threadBranches: {},
    });

    // Code index: the build runs in a worker process; its status streams until it is ready.
    const statuses = yield* indexed.until(
      (status) => status.projectId === projectId && status.state === "ready",
    );
    const ready = statuses.at(-1);
    assert.ok(ready);
    assert.deepEqual([ready.files, ready.totalFiles], [4, 4], "both .ml and both .ts parsed");
    assert.include(ready.languages, "TypeScript");
    const graph = yield* socket.call(WS_METHODS.codeIndexLocalGraph, {
      projectId,
      cwd: root,
      roots: ["ocaml/view.ml", "web/shell.ts"],
      depth: 1,
      uses: true,
      usedBy: false,
      dependencies: false,
      level: "file",
      expandedNeighbours: [],
      expandedContents: [],
      collapsedContents: [],
    });
    assert.deepEqual(graph.links.map((link) => [link.from, link.to]).toSorted(), [
      ["ocaml/view.ml", "ocaml/reducer.ml"],
      ["web/shell.ts", "web/reducer.ts"],
    ]);
  }).pipe(Effect.scoped, Effect.provide(layerRuntime)),
);
