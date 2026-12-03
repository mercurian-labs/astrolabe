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

/** The RPCs a native client needs for the MVP and for opening project docs, diffs and the code graph. */
export const ALMAGIST_RPCS = {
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
] as const;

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

/**
 * Moves every shared schema into `$defs`, named after the contracts export it comes from, so a
 * type used in many places (a turn item, a thread) is written once. The policy runs in encounter
 * order, so synthetic names are stable across runs.
 */
function makeReferencePolicy(): SchemaRepresentation.ReferencePolicy {
  const names = new Map<SchemaAST.AST, string>();
  for (const [name, value] of Object.entries(Contracts)) {
    if (!Schema.isSchema(value)) continue;
    const codec = Schema.toCodecJson(value);
    for (const ast of [value.ast, codec.ast, SchemaAST.toEncoded(codec.ast)]) {
      // Encoded leaves are shared singletons: every branded id encodes to the one String node.
      if ((ast._tag === "Objects" || ast._tag === "Union") && !names.has(ast)) names.set(ast, name);
    }
  }
  let anonymous = 0;
  return ({ ast, occurrences, identifier }) =>
    identifier ?? names.get(ast) ?? (occurrences > 1 ? `Shared${(anonymous += 1)}` : undefined);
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
  const tags = Object.values(ALMAGIST_RPCS).flat();
  const roots: Array<Schema.Top> = [];
  const register = (schema: Schema.Top) => roots.push(schema) - 1;
  const rpcs = tags.map((tag) => {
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
  const named = Object.entries(NAMED_ROOTS).map(([name, schema]) => ({
    name,
    index: register(schema),
  }));
  const document = SchemaRepresentation.toJsonSchemaMultiDocument(
    SchemaRepresentation.toRepresentations(
      roots.map((schema) => Schema.toCodecJson(schema).ast) as [
        SchemaAST.AST,
        ...Array<SchemaAST.AST>,
      ],
      { referencePolicy: makeReferencePolicy() },
    ),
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
        auth: "Authorization: Bearer <access_token> from POST /oauth/token; DPoP-bound tokens add a DPoP proof header.",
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
    http: httpContract(),
  };
}
