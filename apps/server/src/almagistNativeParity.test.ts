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
  AuthPairingCredentialResult,
  AuthTokenExchangeGrantType,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  ORCHESTRATION_V2_WS_METHODS,
  WS_METHODS,
  WsRpcGroup,
} from "@t3tools/contracts";
import * as NetService from "@t3tools/shared/Net";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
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
import { HttpClient, HttpClientRequest, type HttpClientResponse } from "effect/http";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { Rpc, type RpcGroup, RpcSchema } from "effect/rpc";

import { makeDpopKey } from "./auth/dpop.testkit.ts";
import * as ServerConfig from "./config.ts";
import { BUILT_IN_DRIVERS } from "./provider/builtInDrivers.ts";
import { runServer } from "./server.ts";

// The whole server as `almagist serve` runs it, in this process, against a temp home. Every flow
// goes over loopback HTTP and a real /ws socket carrying the raw JSON frames the native (OCaml)
// client writes, so a server change that breaks that client fails here.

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
const decodePairingResult = Schema.decodeUnknownEffect(
  Schema.toCodecJson(AuthPairingCredentialResult),
);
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
    yield* fs.makeTempDirectoryScoped({ prefix: "almagist-native-parity-" }),
  );
  const workspace = path.join(baseDir, "workspace");
  yield* fs.makeDirectory(workspace, { recursive: true });
  const base = yield* ServerConfig.ServerConfig.pipe(
    Effect.provide(ServerConfig.layerTest(workspace, baseDir)),
  );
  // No provider probes, update checks or tunnels: the server never leaves loopback. Threads
  // need one enabled instance; Codex points at a binary that does not exist, so nothing runs.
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

type DpopKey = ReturnType<typeof makeDpopKey>;
interface Session {
  readonly token: string;
  readonly tokenType: "Bearer" | "DPoP";
  readonly key?: DpopKey;
}

const signProof = Effect.fn("test.signProof")(function* (
  key: DpopKey,
  method: string,
  url: string,
  token: string,
) {
  const iat = Math.floor((yield* Clock.currentTimeMillis) / 1_000);
  return key.sign({ method, url, token, iat });
});

const send = (request: HttpClientRequest.HttpClientRequest) =>
  HttpClient.execute(request).pipe(Effect.orDie);

const exchangeCredential = Effect.fn("test.exchangeCredential")(function* (
  server: LiveServer,
  credential: string,
  key?: DpopKey,
) {
  const url = `${server.origin}/oauth/token`;
  const request = HttpClientRequest.post(url).pipe(
    HttpClientRequest.bodyUrlParams({
      grant_type: AuthTokenExchangeGrantType,
      subject_token: credential,
      subject_token_type: AuthEnvironmentBootstrapTokenType,
      requested_token_type: AuthAccessTokenType,
      client_label: "Almagist Native",
      client_device_type: "desktop",
      client_os: "macOS",
    }),
  );
  return yield* send(
    key
      ? HttpClientRequest.setHeader(request, "dpop", yield* signProof(key, "POST", url, credential))
      : request,
  );
});

const openSession = Effect.fn("test.openSession")(function* (
  server: LiveServer,
  credential: string,
  key?: DpopKey,
) {
  const response = yield* exchangeCredential(server, credential, key);
  assert.equal(response.status, 200);
  const result = yield* decodeTokenResult(yield* response.json);
  return {
    token: result.access_token,
    tokenType: result.token_type,
    ...(key ? { key } : {}),
  } satisfies Session;
});

/** Sets the session's HTTP auth as the native client does: Bearer, or DPoP plus a fresh proof. */
const authorize = Effect.fn("test.authorize")(function* (
  session: Session,
  request: HttpClientRequest.HttpClientRequest,
) {
  if (!session.key) {
    return HttpClientRequest.setHeader(request, "authorization", `Bearer ${session.token}`);
  }
  const proof = yield* signProof(session.key, request.method, request.url, session.token);
  return HttpClientRequest.setHeaders(request, {
    authorization: `DPoP ${session.token}`,
    dpop: proof,
  });
});

const mintTicket = Effect.fn("test.mintTicket")(function* (
  server: LiveServer,
  session: Session,
  use: "rpc" | "media",
) {
  const response = yield* send(
    yield* authorize(
      session,
      HttpClientRequest.post(`${server.origin}/api/auth/websocket-ticket/${use}`),
    ),
  );
  assert.equal(response.status, 200);
  return (yield* decodeTicket(yield* response.json)).ticket;
});

type WsRpcs = RpcGroup.Rpcs<typeof WsRpcGroup>;
type WsTag = WsRpcs["_tag"];
type WsSuccess<Tag extends WsTag> = Rpc.Success<Rpc.ExtractTag<WsRpcs, Tag>>;
// The group's typed middleware set is not assignable to the erased one; the runtime objects are.
const wsRpcs = WsRpcGroup.requests as unknown as ReadonlyMap<string, Rpc.AnyWithProps>;

class SocketRefused extends Schema.TaggedError<SocketRefused>()("SocketRefused", {
  status: Schema.Number,
}) {}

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
const openRpcSocket = Effect.fn("test.openRpcSocket")(function* (
  server: LiveServer,
  query: Readonly<Record<string, string>>,
) {
  const url = new URL("/ws", server.origin.replace(/^http/u, "ws"));
  url.searchParams.set(ORCHESTRATION_PROTOCOL_QUERY_PARAM, String(ORCHESTRATION_PROTOCOL_VERSION));
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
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
  yield* Effect.callback<void, SocketRefused>((resume) => {
    socket.once("open", () => resume(Effect.void));
    socket.once("unexpected-response", (_request, response) =>
      resume(Effect.fail(new SocketRefused({ status: response.statusCode ?? 0 }))),
    );
    socket.once("error", (cause) => resume(Effect.die(cause)));
  });

  let nextId = 0;
  const request = (tag: string, payload: object) => {
    nextId += 1;
    const id = String(nextId);
    return Deferred.make<unknown>().pipe(
      Effect.tap((exit) =>
        Effect.sync(() => {
          exits.set(id, exit);
          sendFrame({ _tag: "Request", id, tag, payload, headers: [] });
        }),
      ),
      Effect.map((exit) => ({ id, exit })),
    );
  };

  const call = Effect.fn("test.rpcCall")(function* <Tag extends WsTag>(tag: Tag, payload: object) {
    const rpc = rpcOf(tag);
    const { exit } = yield* request(tag, payload);
    const decodeExit = jsonDecoder<Exit.Exit<unknown, unknown>>(Rpc.exitSchema(rpc));
    const decoded = yield* decodeExit(yield* Deferred.await(exit)).pipe(Effect.orDie);
    if (Exit.isFailure(decoded)) return yield* Effect.die(Cause.squash(decoded.cause));
    return decoded.value as WsSuccess<Tag>;
  });

  /** Opens a stream; `next` takes the next chunk's decoded values. */
  const subscribe = Effect.fn("test.rpcSubscribe")(function* (tag: WsTag, payload: object) {
    const success = rpcOf(tag).successSchema;
    assert.ok(RpcSchema.isStreamSchema(success), `${tag} streams`);
    const decodeItem = jsonDecoder<unknown>(success.success);
    const queue = yield* Queue.unbounded<ReadonlyArray<unknown>>();
    nextId += 1;
    const id = String(nextId);
    chunks.set(id, queue);
    yield* Effect.acquireRelease(
      Effect.sync(() => sendFrame({ _tag: "Request", id, tag, payload, headers: [] })),
      () => Effect.sync(() => sendFrame({ _tag: "Interrupt", requestId: id })),
    );
    return {
      next: Queue.take(queue).pipe(
        Effect.flatMap((values) => Effect.forEach(values, (value) => decodeItem(value))),
        Effect.orDie,
      ),
    };
  });
  return { call, subscribe };
});

const prepareRpcSocket = Effect.fn("test.prepareRpcSocket")(function* (server: LiveServer) {
  const session = yield* openSession(server, server.credential);
  const ticket = yield* mintTicket(server, session, "rpc");
  return yield* openRpcSocket(server, { wsTicket: ticket });
});

const readBytes = (response: HttpClientResponse.HttpClientResponse) =>
  response.arrayBuffer.pipe(
    Effect.orDie,
    Effect.map((buffer) => new Uint8Array(buffer)),
  );

it.live("pairs Bearer and DPoP-bound sessions and authorizes each the way it was bound", () =>
  Effect.gen(function* () {
    const server = yield* bootServer();
    const bearer = yield* openSession(server, server.credential);
    assert.equal(bearer.tokenType, "Bearer");

    const replayed = yield* exchangeCredential(server, server.credential);
    assert.equal(replayed.status, 401, "a pairing credential pairs one client");

    const paired = yield* send(
      yield* authorize(
        bearer,
        HttpClientRequest.post(`${server.origin}/api/auth/pairing-token`).pipe(
          HttpClientRequest.bodyJsonUnsafe({ label: "Almagist Native" }),
        ),
      ),
    );
    assert.equal(paired.status, 200);
    const pairing = yield* decodePairingResult(yield* paired.json);

    const key = makeDpopKey();
    const dpop = yield* openSession(server, pairing.credential, key);
    assert.equal(dpop.tokenType, "DPoP");

    const bearerMedia = yield* mintTicket(server, bearer, "media");
    const dpopMedia = yield* mintTicket(server, dpop, "media");
    assert.notEqual(bearerMedia, dpopMedia);

    const mediaUrl = `${server.origin}/api/auth/websocket-ticket/media`;
    const asBearer = yield* send(
      HttpClientRequest.post(mediaUrl).pipe(
        HttpClientRequest.setHeader("authorization", `Bearer ${dpop.token}`),
      ),
    );
    assert.equal(asBearer.status, 401, "a DPoP-bound token is refused as Bearer");

    const proof = yield* signProof(key, "POST", mediaUrl, dpop.token);
    const withProof = HttpClientRequest.post(mediaUrl).pipe(
      HttpClientRequest.setHeaders({ authorization: `DPoP ${dpop.token}`, dpop: proof }),
    );
    assert.equal((yield* send(withProof)).status, 200);
    const replayedProof = yield* send(withProof);
    assert.equal(replayedProof.status, 401, "each proof's jti is accepted once");
    assert.match(replayedProof.headers["www-authenticate"] ?? "", /^DPoP/u);

    // A DPoP session's rpc ticket is bound to its key: the upgrade must carry a proof over it.
    const unproven = yield* openRpcSocket(server, {
      wsTicket: yield* mintTicket(server, dpop, "rpc"),
    }).pipe(Effect.flip);
    assert.equal(unproven.status, 401);
    const boundTicket = yield* mintTicket(server, dpop, "rpc");
    const wsProof = yield* signProof(key, "GET", `${server.origin}/ws`, boundTicket);
    const socket = yield* openRpcSocket(server, { wsTicket: boundTicket, dpop: wsProof });
    const config = yield* socket.call(WS_METHODS.serverGetConfig, {});
    assert.equal(config.cwd, `${server.baseDir}/workspace`);

    const mediaTicketOnWs = yield* openRpcSocket(server, { wsTicket: bearerMedia }).pipe(
      Effect.flip,
    );
    assert.equal(mediaTicketOnWs.status, 401, "a media ticket never opens /ws");
  }).pipe(Effect.scoped, Effect.provide(layerRuntime)),
);

it.live("drives projects, threads and the sidebar lifecycle over a native RPC socket", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const server = yield* bootServer();
    const socket = yield* prepareRpcSocket(server);
    const O = ORCHESTRATION_V2_WS_METHODS;

    const config = yield* socket.call(WS_METHODS.serverGetConfig, {});
    assert.equal(config.cwd, `${server.baseDir}/workspace`);

    const created = yield* socket.call(WS_METHODS.projectsCreateNew, { name: "Almagist Parity" });
    assert.ok(created.workspaceRoot.startsWith(`${server.baseDir}/projects/`));
    assert.ok(yield* fs.exists(created.workspaceRoot));

    const launched = yield* socket.call(O.launchThread, {
      commandId: "command-launch-1",
      creationSource: "web",
      projectId: created.projectId,
      title: "Port the reducer",
      generateTitle: false,
      modelSelection: { instanceId: "codex", model: "gpt-5.4" },
      runtimeMode: "full-access",
      interactionMode: "default",
      workspaceStrategy: { type: "root" },
    });
    const threadId = launched.threadId;
    assert.equal(launched.resumed, false);
    assert.equal(launched.projection.thread.projectId, created.projectId);
    assert.equal(launched.projection.thread.title, "Port the reducer");

    let commandCount = 0;
    const dispatch = (command: object) => {
      commandCount += 1;
      return socket.call(O.dispatchCommand, {
        commandId: `command-lifecycle-${commandCount}`,
        threadId,
        ...command,
      });
    };
    const thread = socket
      .call(O.getThreadProjection, { threadId })
      .pipe(Effect.map((projection) => projection.thread));

    yield* dispatch({ type: "thread.metadata.update", title: "Port the shell reducer" });
    assert.equal((yield* thread).title, "Port the shell reducer");

    yield* dispatch({ type: "thread.pin" });
    assert.ok((yield* thread).pinnedAt);
    yield* dispatch({ type: "thread.unpin" });
    assert.notOk((yield* thread).pinnedAt);

    const snoozedUntil = DateTime.formatIso(DateTime.add(yield* DateTime.now, { days: 1 }));
    yield* dispatch({ type: "thread.snooze", snoozedUntil });
    const snoozed = (yield* thread).snoozedUntil;
    assert.equal(snoozed && DateTime.formatIso(snoozed), snoozedUntil);
    yield* dispatch({ type: "thread.unsnooze", reason: "user" });
    assert.notOk((yield* thread).snoozedUntil);

    yield* dispatch({ type: "thread.settle" });
    const settled = yield* thread;
    assert.equal(settled.settledOverride, "settled");
    assert.ok(settled.settledAt);
    yield* dispatch({ type: "thread.unsettle", reason: "user" });
    const unsettled = yield* thread;
    assert.equal(unsettled.settledOverride, "active");
    assert.isNull(unsettled.settledAt);

    yield* dispatch({ type: "thread.archive" });
    assert.ok((yield* thread).archivedAt);
    yield* dispatch({ type: "thread.unarchive" });
    assert.isNull((yield* thread).archivedAt);

    // Mark unread needs a finished run. The message starts a real run, which ends when Codex's
    // missing binary fails to spawn; each pushed thread update re-reads the projection.
    const updates = yield* socket.subscribe(O.subscribeThread, { threadId });
    yield* dispatch({
      type: "message.dispatch",
      messageId: "message-1",
      text: "Port the shell reducer to OCaml.",
      attachments: [],
      createdBy: "user",
      creationSource: "web",
      dispatchMode: { type: "start_immediately" },
    });
    let finished = yield* socket.call(O.getThreadProjection, { threadId });
    while (!finished.runs.some((run) => run.completedAt !== null)) {
      yield* updates.next;
      finished = yield* socket.call(O.getThreadProjection, { threadId });
    }
    assert.deepEqual(
      finished.messages.map((message) => [message.role, message.text]),
      [["user", "Port the shell reducer to OCaml."]],
    );

    const now = DateTime.formatIso(yield* DateTime.now);
    yield* dispatch({ type: "thread.visit", visitedAt: now, opened: true });
    assert.equal(DateTime.formatIso((yield* thread).lastVisitedAt ?? DateTime.makeUnsafe(0)), now);
    yield* dispatch({ type: "thread.mark-unread" });
    const unread = (yield* thread).lastVisitedAt;
    assert.ok(unread && DateTime.isLessThan(unread, DateTime.makeUnsafe(now)));

    const item = (id: string, ordinal: number) => ({
      id,
      threadId,
      runId: "run-1",
      nodeId: null,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal,
      status: "completed",
      title: null,
      startedAt: now,
      completedAt: now,
      updatedAt: now,
    });
    const described = yield* socket.call(WS_METHODS.workLogDescribe, {
      locale: "en",
      items: [
        {
          ...item("cmd-1", 1),
          type: "command_execution",
          input: "dune build @runtest",
          output: "ok",
          exitCode: 0,
        },
        {
          ...item("mcp-1", 2),
          type: "dynamic_tool",
          toolName: "mcp__t3-code__t3_thread_read",
          input: { threadId },
          output: { ok: true },
        },
      ],
    });
    assert.equal(described.locale, "en");
    assert.deepEqual(
      described.entries.map((entry) => [entry.itemId, entry.label]),
      [
        ["cmd-1", "dune build @runtest"],
        ["mcp-1", "Read a T3 thread"],
      ],
    );
    assert.deepEqual(described.group, { label: "Ran 1 command and read 1 thread", failed: false });
  }).pipe(Effect.scoped, Effect.provide(layerRuntime)),
);

// A 1x1 PNG, so the server reads real image dimensions from the uploaded bytes.
const PNG_BYTES = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  ),
  (char) => char.charCodeAt(0),
);
const TEXT_BYTES = new TextEncoder().encode("let reducer = ()\n(* parity *)\n");

it.live("round-trips attachments byte for byte through signed upload and asset URLs", () =>
  Effect.gen(function* () {
    const server = yield* bootServer();
    const socket = yield* prepareRpcSocket(server);

    const uploads = [
      {
        input: { type: "image", name: "reducer.png", mimeType: "image/png" },
        bytes: PNG_BYTES,
        disposition: "inline",
      },
      {
        input: { type: "file", name: "reducer.ml", mimeType: "text/plain" },
        bytes: TEXT_BYTES,
        disposition: "attachment",
      },
    ] as const;
    for (const upload of uploads) {
      const signed = yield* socket.call(WS_METHODS.attachmentsCreateUploadUrl, {
        ...upload.input,
        sizeBytes: upload.bytes.byteLength,
      });
      // The signed URL is the credential: no Authorization header.
      const post = (bytes: Uint8Array) =>
        send(
          HttpClientRequest.post(`${server.origin}${signed.relativeUrl}`).pipe(
            HttpClientRequest.bodyUint8Array(bytes, upload.input.mimeType),
          ),
        );
      assert.equal((yield* post(upload.bytes)).status, 204);
      assert.equal((yield* post(upload.bytes)).status, 204, "retrying the same bytes succeeds");
      const other = upload.bytes.toReversed();
      assert.equal((yield* post(other)).status, 409, "an upload URL stores one file");

      const asset = yield* socket.call(WS_METHODS.assetsCreateUrl, {
        resource: {
          _tag: "attachment",
          attachmentId: signed.attachmentId,
          mimeType: upload.input.mimeType,
          disposition: upload.disposition,
        },
      });
      const downloaded = yield* send(HttpClientRequest.get(`${server.origin}${asset.relativeUrl}`));
      assert.equal(downloaded.status, 200);
      assert.deepEqual(yield* readBytes(downloaded), upload.bytes);
      if (upload.input.type === "image") {
        assert.deepEqual(asset.imageDimensions, { width: 1, height: 1 });
      }
    }

    const forged = yield* send(
      HttpClientRequest.post(`${server.origin}/api/attachments/upload/not-a-signed-token`).pipe(
        HttpClientRequest.bodyUint8Array(TEXT_BYTES, "text/plain"),
      ),
    );
    assert.equal(forged.status, 404);
  }).pipe(Effect.scoped, Effect.provide(layerRuntime)),
);
