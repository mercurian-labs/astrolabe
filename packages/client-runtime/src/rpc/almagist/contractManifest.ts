import * as Contracts from "@t3tools/contracts";
import {
  CLIENT_CAPABILITIES_QUERY_PARAM,
  EnvironmentHttpApi,
  HTTP_USAGE_LIMIT_SOURCES_CAPABILITY,
  ORCHESTRATION_PROTOCOL_HEADER,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  ORCHESTRATION_V2_WS_METHODS,
  OrchestrationV2Command,
  OrchestrationV2DomainEvent,
  OrchestrationV2ShellHttpSnapshot,
  OrchestrationV2ShellSnapshot,
  OrchestrationV2ShellStreamItem,
  OrchestrationV2ThreadProjection,
  OrchestrationV2ThreadStreamItem,
  OrchestrationV2TurnItem,
  SETTINGS_SECRET_REFERENCES_CAPABILITY,
  WS_METHODS,
} from "@t3tools/contracts";
import { SOCKET_FRAME_PARTS_QUERY_PARAM } from "@t3tools/shared/socketFrameParts";
import * as Duration from "effect/Duration";
import * as Schema from "effect/Schema";
import * as SchemaAST from "effect/SchemaAST";
import * as SchemaRepresentation from "effect/SchemaRepresentation";
import * as OpenApi from "effect/http-api/OpenApi";
import * as Rpc from "effect/rpc/Rpc";

import { PING_TIMEOUT } from "../protocol.ts";
import { rpcOf, streamItemSchema } from "./wire.ts";

const O = ORCHESTRATION_V2_WS_METHODS;

/** The RPCs of the first manifest: the MVP, project docs, diffs and the code graph. */
const MVP_RPCS = {
  connection: [WS_METHODS.serverProbe, WS_METHODS.subscribeServerConfig],
  orchestration: [
    O.subscribeShell,
    O.subscribeThread,
    O.dispatchCommand,
    O.getTurnItem,
    O.getThreadProjection,
    O.subscribeCommandOutput,
    O.getTurnDiff,
    O.getFullThreadDiff,
  ],
  workLog: [WS_METHODS.workLogDescribe],
  projectDocs: [
    WS_METHODS.projectRootsList,
    WS_METHODS.projectRootsDocPaths,
    WS_METHODS.wikiList,
    WS_METHODS.wikiSubscribe,
    WS_METHODS.wikiIndex,
    WS_METHODS.wikiReadNote,
    WS_METHODS.wikiQuery,
    WS_METHODS.wikiReadFiles,
    WS_METHODS.wikiListFiles,
    WS_METHODS.documentsSubscribe,
  ],
  files: [WS_METHODS.projectsListEntries, WS_METHODS.projectsReadFile],
  diffs: [
    WS_METHODS.vcsReadBaseText,
    WS_METHODS.reviewGetDiffPreview,
    WS_METHODS.reviewGetDiffFileContents,
    WS_METHODS.reviewGetRecentFiles,
  ],
  codeGraph: [WS_METHODS.codeIndexSubscribe, WS_METHODS.codeIndexLocalGraph],
} as const;

/** Added for the Phase 1 daily agent loop: projects, launching threads, config and attachments. */
const PHASE_ONE_RPCS = {
  projects: [WS_METHODS.projectsMutate, WS_METHODS.projectsCreateNew],
  agentLoop: [O.launchThread, WS_METHODS.serverGetConfig],
  attachments: [
    WS_METHODS.attachmentsCreateUploadUrl,
    WS_METHODS.attachmentsDelete,
    WS_METHODS.assetsCreateUrl,
  ],
} as const;

/** The RPCs a native client needs, in manifest order. */
export const ALMAGIST_RPCS = { ...MVP_RPCS, ...PHASE_ONE_RPCS };

/**
 * The `orchestration.dispatchCommand` command types behind each Phase 1 workflow. They share that
 * RPC's payload schema, `OrchestrationV2Command`, discriminated by `type`.
 */
export const ALMAGIST_DISPATCH_COMMANDS = {
  threadLifecycle: [
    "thread.create",
    "thread.metadata.update",
    "thread.pin",
    "thread.unpin",
    "thread.pin.reorder",
    "thread.snooze",
    "thread.unsnooze",
    "thread.settle",
    "thread.unsettle",
    "thread.archive",
    "thread.unarchive",
    "thread.mark-unread",
    "thread.visit",
    "thread.delete",
  ],
  messages: ["message.dispatch", "run.interrupt", "thread.stop"],
  userInput: ["runtime-request.respond", "thread.user-input.dismiss"],
  approvals: ["runtime-request.respond"],
  planMode: ["thread.interaction-mode.set", "message.dispatch"],
  queueAndSteer: [
    "message.dispatch",
    "queued-run.edit",
    "queued-run.cancel",
    "queued-run.reorder",
    "queued-run.start",
    "queued-message.promote-to-steer",
    "queue.resume",
  ],
  threadConfiguration: [
    "thread.model-selection.set",
    "thread.runtime-mode.set",
    "thread.interaction-mode.set",
  ],
} as const;

/** HTTP routes of `EnvironmentHttpApi` a native client calls, as OpenAPI paths. */
const ALMAGIST_HTTP_PATHS = [
  "/.well-known/t3/environment",
  "/oauth/token",
  "/api/auth/session",
  "/api/auth/websocket-ticket",
  "/api/auth/websocket-ticket/{use}",
  "/api/orchestration/shell",
  "/api/orchestration/threads/{threadId}",
  "/api/orchestration/threads/{threadId}/bounded",
  "/api/orchestration/threads/{threadId}/history",
  "/api/projects",
  "/api/projects/mutate",
] as const;

const signedTokenParameter = (name: string, description: string) => ({
  name,
  in: "path",
  required: true,
  description,
  schema: { type: "string" },
});

const textResponse = (description: string) => ({
  description,
  content: { "text/plain": { schema: { type: "string" } } },
});

/**
 * Routes outside `EnvironmentHttpApi`: the server answers them from a signed path a WebSocket RPC
 * minted, so they take no Authorization header. Mirrors `layerAttachmentUploadRoute` and
 * `layerAssetRoute` in apps/server/src/http.ts.
 */
const SIGNED_URL_PATHS = {
  "/api/attachments/upload/{token}": {
    post: {
      summary: "Upload an attachment's bytes",
      description:
        "The path is `relativeUrl` from attachments.createUploadUrl, valid until its `expiresAt` (epoch ms). Send exactly `sizeBytes` bytes; Content-Length, when sent, must equal it. Then send the message with the returned `attachmentId` in `attachments`, or discard it with attachments.delete.",
      security: [],
      parameters: [signedTokenParameter("token", "`<payload>.<signature>`, opaque to clients.")],
      requestBody: {
        required: true,
        content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } },
      },
      responses: {
        "204": { description: "Stored." },
        "400": textResponse("The body or Content-Length does not match `sizeBytes`."),
        "404": textResponse("The token is malformed, forged or expired."),
        "409": textResponse("The attachment id already holds different bytes."),
        "500": textResponse("The server could not store the upload."),
      },
    },
  },
  "/api/assets/{token}/{fileName}": {
    get: {
      summary: "Read a file through a signed asset URL",
      description:
        "The path is `relativeUrl` from assets.createUrl, valid until its `expiresAt` (epoch ms); mint a new one after that. HEAD is answered the same way without a body.",
      security: [],
      parameters: [
        signedTokenParameter("token", "Opaque to clients."),
        signedTokenParameter("fileName", "The file's name, for downloads and type sniffing."),
        {
          name: "Range",
          in: "header",
          required: false,
          description: "A single byte range, for media seeking.",
          schema: { type: "string" },
        },
      ],
      responses: {
        "200": {
          description: "The file.",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        "206": {
          description: "The requested range.",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        "404": textResponse("The token is malformed, forged or expired, or the file changed."),
        "502": { description: "A source control host's media could not be fetched." },
      },
    },
  },
} as const;

const NAMED_ROOTS = {
  OrchestrationV2TurnItem,
  OrchestrationV2DomainEvent,
  OrchestrationV2Command,
  OrchestrationV2ThreadProjection,
  OrchestrationV2ThreadStreamItem,
  OrchestrationV2ShellSnapshot,
  OrchestrationV2ShellHttpSnapshot,
  OrchestrationV2ShellStreamItem,
} as const;

function contractNames(): Map<SchemaAST.AST, string> {
  const names = new Map<SchemaAST.AST, string>();
  for (const [name, value] of Object.entries(Contracts)) {
    if (!Schema.isSchema(value)) continue;
    const codec = Schema.toCodecJson(value);
    for (const ast of [value.ast, codec.ast, SchemaAST.toEncoded(codec.ast)]) {
      // Encoded leaves are shared singletons: every branded id encodes to the one String node.
      if ((ast._tag === "Objects" || ast._tag === "Union") && !names.has(ast)) names.set(ast, name);
    }
  }
  return names;
}

/**
 * Moves every shared schema into `$defs`, named after the contracts export it comes from, so a
 * type used in many places (a turn item, a thread) is written once. The policy runs in encounter
 * order, so synthetic names are stable across runs.
 */
function makeReferencePolicy(): SchemaRepresentation.ReferencePolicy {
  const names = contractNames();
  let anonymous = 0;
  return ({ ast, occurrences, identifier }) =>
    identifier ?? names.get(ast) ?? (occurrences > 1 ? `Shared${(anonymous += 1)}` : undefined);
}

/**
 * Keeps the first manifest's `$defs` byte for byte as roots are added: schemas reachable from
 * the first `frozenCount` roots keep the name (or inlining) they had alone, and only schemas new
 * to the later roots get synthetic names, numbered after the last frozen one.
 */
function makeAppendOnlyReferencePolicy(
  roots: ReadonlyArray<SchemaAST.AST>,
  frozenCount: number,
): SchemaRepresentation.ReferencePolicy {
  const frozen = new Map<SchemaAST.AST, string | undefined>();
  const first = makeReferencePolicy();
  SchemaRepresentation.toRepresentations(
    roots.slice(0, frozenCount) as [SchemaAST.AST, ...Array<SchemaAST.AST>],
    {
      referencePolicy: (input) => {
        const name = first(input);
        frozen.set(input.ast, name);
        return name;
      },
    },
  );
  let anonymous = [...frozen.values()].filter((name) => name?.startsWith("Shared")).length;
  const names = contractNames();
  return ({ ast, occurrences, identifier }) =>
    frozen.has(ast)
      ? frozen.get(ast)
      : (identifier ??
        names.get(ast) ??
        (occurrences > 1 ? `Shared${(anonymous += 1)}` : undefined));
}

function literalTypes(members: ReadonlyArray<{ readonly fields: { readonly type: unknown } }>) {
  return members
    .flatMap((member) => {
      const type = member.fields.type as {
        readonly literal?: string;
        readonly literals?: ReadonlyArray<string>;
      };
      return type.literals ?? (type.literal === undefined ? [] : [type.literal]);
    })
    .sort();
}

/** Every `$ref` reachable from `value`, followed through `components.schemas`. */
function reachableComponents(value: unknown, components: Record<string, unknown>): Set<string> {
  const found = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node)) {
      if (key === "$ref" && typeof child === "string") {
        const name = child.replace("#/components/schemas/", "");
        if (!found.has(name) && name in components) {
          found.add(name);
          visit(components[name]);
        }
      } else {
        visit(child);
      }
    }
  };
  visit(value);
  return found;
}

function httpContract() {
  const spec = OpenApi.fromApi(EnvironmentHttpApi, {
    referencePolicy: makeReferencePolicy(),
  }) as unknown as {
    readonly paths: Record<string, unknown>;
    readonly components: { readonly schemas: Record<string, unknown> } & Record<string, unknown>;
  };
  const paths = Object.fromEntries(
    ALMAGIST_HTTP_PATHS.map((path) => {
      const operation = spec.paths[path];
      if (operation === undefined) throw new Error(`EnvironmentHttpApi has no path ${path}`);
      return [path, operation];
    }),
  );
  const used = reachableComponents(paths, spec.components.schemas);
  return {
    format:
      "OpenAPI 3.1 operations generated by effect/http-api/OpenApi.fromApi(EnvironmentHttpApi)",
    paths,
    signedUrlPaths: SIGNED_URL_PATHS,
    components: {
      ...spec.components,
      schemas: Object.fromEntries(
        Object.keys(spec.components.schemas)
          .filter((name) => used.has(name))
          .sort()
          .map((name) => [name, spec.components.schemas[name]]),
      ),
    },
  };
}

function rpcContract() {
  const roots: Array<SchemaAST.AST> = [];
  const register = (schema: Schema.Top) => roots.push(Schema.toCodecJson(schema).ast) - 1;
  const describe = (tags: ReadonlyArray<string>) =>
    tags.map((tag) => {
      const rpc = rpcOf(tag);
      const exit = Rpc.exitSchema(rpc);
      const item = streamItemSchema(rpc);
      return {
        tag,
        kind: item === null ? ("unary" as const) : ("stream" as const),
        payload: register(rpc.payloadSchema),
        success: item === null ? register(exit.value as Schema.Top) : null,
        streamItem: item === null ? null : register(item),
        error: register(exit.error as Schema.Top),
      };
    });
  // Registration order is the first manifest's, so its `$defs` keep their names.
  const mvp = describe(Object.values(MVP_RPCS).flat());
  const named = Object.entries(NAMED_ROOTS).map(([name, schema]) => ({
    name,
    index: register(schema),
  }));
  const frozenCount = roots.length;
  const rpcs = [...mvp, ...describe(Object.values(PHASE_ONE_RPCS).flat())];
  const document = SchemaRepresentation.toJsonSchemaMultiDocument(
    SchemaRepresentation.toRepresentations(roots as [SchemaAST.AST, ...Array<SchemaAST.AST>], {
      referencePolicy: makeAppendOnlyReferencePolicy(roots, frozenCount),
    }),
  );
  const at = (index: number | null) => (index === null ? null : document.schemas[index]);
  return {
    dialect: "https://json-schema.org/draft/2020-12/schema",
    methods: Object.fromEntries(
      rpcs.map((rpc) => [
        rpc.tag,
        {
          kind: rpc.kind,
          payload: at(rpc.payload),
          ...(rpc.kind === "unary"
            ? { success: at(rpc.success) }
            : { streamItem: at(rpc.streamItem) }),
          error: at(rpc.error),
        },
      ]),
    ),
    roots: Object.fromEntries(named.map(({ name, index }) => [name, at(index)])),
    $defs: Object.fromEntries(
      Object.keys(document.definitions)
        .sort()
        .map((key) => [key, document.definitions[key]]),
    ),
  };
}

export function buildContractManifest() {
  const rpc = rpcContract();
  return {
    manifestVersion: 1,
    name: "almagist-contract-v1",
    groups: ALMAGIST_RPCS,
    protocol: {
      orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
      webSocket: {
        path: "/ws",
        query: {
          [ORCHESTRATION_PROTOCOL_QUERY_PARAM]: String(ORCHESTRATION_PROTOCOL_VERSION),
          wsTicket: "The `ticket` from POST /api/auth/websocket-ticket/rpc, single use.",
        },
        incompatibleProtocolResponse: {
          status: 426,
          body: {
            code: "orchestration_protocol_incompatible",
            orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
          },
        },
        serialization:
          "effect/rpc RpcSerialization.layerJson: one JSON message per text frame, or a JSON array of messages; values encoded with Schema.toCodecJson of each RPC's schemas.",
        requestIds:
          "Client-chosen numbers, unique per socket; every Chunk/Exit/Ack/Interrupt names the request it belongs to.",
        tracingFields:
          "Requests may omit traceId/spanId/sampled; the server does not trace sockets.",
      },
      http: {
        orchestrationProtocolHeader: {
          name: ORCHESTRATION_PROTOCOL_HEADER,
          value: String(ORCHESTRATION_PROTOCOL_VERSION),
        },
        auth: "Authorization: Bearer <access_token> from POST /oauth/token. A DPoP-bound token (token_type 'DPoP') uses `Authorization: DPoP <access_token>` plus a `DPoP: <proof JWT>` header; sending it as Bearer is rejected.",
        dpop: {
          tokenRequest:
            "POST /oauth/token with a `DPoP` proof header binds the token to the proof key; the response's token_type is 'DPoP'.",
          proof:
            "One fresh proof JWT per request, signed with the bound key, over the request's method and URL and the access token's hash; each proof's jti is accepted once. A rejected proof answers 401 with `WWW-Authenticate: DPoP` and never falls back to Bearer.",
          rpcTicket:
            "A DPoP session's `rpc` ticket is bound to its key: open /ws with `wsTicket` and a `dpop` query parameter (or header) holding a proof whose token is the ticket.",
          source: "apps/server/src/auth/EnvironmentAuth.ts, docs/internals/04_environment-auth.md",
        },
        mediaTickets: {
          mint: "POST /api/auth/websocket-ticket/media with the session's HTTP auth (Bearer or DPoP). Works for DPoP sessions.",
          use: "Media routes that cannot carry headers (preview stream, device hub) take `?wsTicket=<ticket>`. A `media` ticket is not bound to the proof key, so it needs no `dpop` parameter and can be reused across several requests until it expires; an `rpc` ticket is refused there, and a `media` ticket is refused on /ws.",
        },
        signedUrls:
          "Attachment uploads and asset reads use URLs minted over the socket (attachments.createUploadUrl, assets.createUrl). The URL is the credential: send no Authorization header. The minting RPC checks scopes; an issued URL stays valid until it expires.",
      },
      liveness: {
        clientPingIntervalSeconds: 5,
        clientPingTimeoutSeconds: Duration.toSeconds(PING_TIMEOUT),
        rule: "Send Ping every interval; any frame received counts as liveness; reconnect when nothing arrives within the timeout.",
      },
      streams: {
        ack: "Send {_tag:'Ack',requestId} after each Chunk you have applied; the server holds further chunks of that stream until acknowledged.",
        serverWindow: {
          countWindowedStreams: [
            WS_METHODS.subscribeServerConfig,
            O.subscribeShell,
            O.subscribeThread,
          ],
          maxUnacknowledgedChunks: 8,
          source: "apps/server/src/terminal/OutputProtocol.ts",
        },
        end: "A stream ends with an Exit for its request id; an Exit Success carries null.",
        exit: "{_tag:'Success',value} | {_tag:'Failure',cause:[{_tag:'Fail',error} | {_tag:'Die',defect} | {_tag:'Interrupt',fiberId}]}; `error` is the method's error schema below, which includes the scope middleware's EnvironmentAuthorizationError.",
        cancel: "Send {_tag:'Interrupt',requestId} to end a stream or cancel a call.",
        socketDefect: "A {_tag:'Defect'} frame ends every pending request on the socket.",
      },
      threadStream: {
        resume:
          "Resubscribe with afterSequence = the last applied sequence; the server replays events after it and may overlap.",
        sequenceRule:
          "Apply a snapshot unconditionally (it replaces state and sets the cursor to snapshotSequence); ignore any event or unknown-event whose sequence <= cursor; otherwise apply and set cursor = sequence.",
        unknownEventRule:
          "A {kind:'event'} item whose event.type is not in knownEventTypes, or a 'turn-item.updated' whose payload.type is not in knownTurnItemTypes, changes nothing but advances the cursor. Unknown items inside snapshot turn-item arrays are dropped.",
        knownEventTypes: literalTypes(OrchestrationV2DomainEvent.members),
        knownTurnItemTypes: literalTypes(OrchestrationV2TurnItem.members),
      },
      shellStream: {
        sequenceRule:
          "Deltas with sequence <= snapshotSequence are ignored; each applied delta sets snapshotSequence.",
        httpFallback:
          "Subscribe with httpSnapshotFallback: true; on {kind:'snapshot-required'} GET /api/orchestration/shell, apply it, then resubscribe with afterSequence = its snapshotSequence and knownProjectIdentities = its projectIdentities.",
        enrichment:
          "A snapshot with resolvedRepositoryIdentityRoots only updates repository identities of listed roots.",
      },
      optIns: {
        note: "Native clients opt into none of these; every one is off unless the client sends it.",
        subscribeThread: [
          "acceptBoundedSnapshot",
          "acceptDeferredWork",
          "acceptCompactTurnItems",
          "acceptDedupedBodies",
          "acceptCompactIds",
        ],
        subscribeShell: ["omitIdleSubagents", "omitOlderSettled"],
        subscribeServerConfig: [
          "environmentThemes",
          "usageLimitSources",
          "usageLimitsCommand",
          "vimrc",
          "workspaceSnapshotsOnDemand",
          "providerCatalogsOnDemand",
          "providerCatalogDigests",
          "providerStatusDeltas",
        ],
        webSocketQuery: {
          [SOCKET_FRAME_PARTS_QUERY_PARAM]:
            "Split large frames into \\u001e-prefixed parts; omit it to receive whole frames.",
          [CLIENT_CAPABILITIES_QUERY_PARAM]: [
            SETTINGS_SECRET_REFERENCES_CAPABILITY,
            HTTP_USAGE_LIMIT_SOURCES_CAPABILITY,
          ],
        },
      },
    },
    rpc,
    dispatchCommands: {
      rpc: O.dispatchCommand,
      note: "Command types of OrchestrationV2Command (rpc.roots.OrchestrationV2Command) per workflow. The reply is the sequence the command's events start at; state changes arrive on the shell and thread streams.",
      workflows: ALMAGIST_DISPATCH_COMMANDS,
    },
    http: httpContract(),
  };
}
