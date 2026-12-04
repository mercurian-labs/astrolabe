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

/** Phase 2: source control, worktrees, pull requests and persistent terminals. */
const PHASE_TWO_RPCS = {
  vcs: [
    WS_METHODS.subscribeVcsStatus,
    WS_METHODS.vcsRefreshStatus,
    WS_METHODS.subscribeVcsBranch,
    WS_METHODS.vcsRefreshBranch,
    WS_METHODS.vcsListRefs,
    WS_METHODS.vcsCreateRef,
    WS_METHODS.vcsSwitchRef,
    WS_METHODS.vcsPull,
    WS_METHODS.vcsInit,
    WS_METHODS.subscribeVcsBaseText,
    WS_METHODS.reviewGetBranchCommits,
    WS_METHODS.gitRunStackedAction,
    WS_METHODS.gitResolvePullRequest,
    WS_METHODS.gitPreparePullRequestThread,
  ],
  worktrees: [
    WS_METHODS.vcsCreateWorktree,
    WS_METHODS.vcsRemoveWorktree,
    WS_METHODS.subscribeWorktreeSetup,
    WS_METHODS.worktreeSetupCancel,
    WS_METHODS.worktreesList,
    WS_METHODS.worktreesOpen,
    WS_METHODS.worktreesCreate,
    WS_METHODS.worktreesRemove,
    WS_METHODS.worktreesSetKept,
    WS_METHODS.worktreesDiscardSetAside,
    WS_METHODS.worktreesSubscribeChanges,
    WS_METHODS.worktreesStatus,
    WS_METHODS.worktreesMarkOpened,
  ],
  pullRequests: [
    WS_METHODS.pullRequestsList,
    WS_METHODS.pullRequestsListStats,
    WS_METHODS.pullRequestsFilterOptions,
    WS_METHODS.pullRequestsSummary,
    WS_METHODS.pullRequestsRouting,
    WS_METHODS.pullRequestsRoutingIdentity,
    WS_METHODS.pullRequestsStack,
    WS_METHODS.pullRequestsLinkedThreads,
    WS_METHODS.pullRequestsDetail,
    WS_METHODS.pullRequestsPreview,
    WS_METHODS.pullRequestsChecks,
    WS_METHODS.pullRequestsActivity,
    WS_METHODS.pullRequestsReviewGuide,
    WS_METHODS.pullRequestsGenerateReviewGuide,
    WS_METHODS.pullRequestsThreadComments,
    WS_METHODS.pullRequestsDiffFileContents,
    WS_METHODS.pullRequestsFilesViewed,
    WS_METHODS.pullRequestsChangeBreakdown,
    WS_METHODS.pullRequestsSetFilesViewed,
    WS_METHODS.pullRequestsRunAction,
    WS_METHODS.pullRequestsUpdate,
    WS_METHODS.pullRequestsComment,
    WS_METHODS.pullRequestsUpdateComment,
    WS_METHODS.pullRequestsSubmitReview,
    WS_METHODS.pullRequestsReplyToThread,
    WS_METHODS.pullRequestsSetThreadResolution,
    WS_METHODS.pullRequestsSetReaction,
    WS_METHODS.pullRequestsInvalidate,
    WS_METHODS.pullRequestsReportState,
    WS_METHODS.pullRequestsSubscribeRefreshes,
    WS_METHODS.pullRequestsSubscribeLinkedThreadRefreshes,
    WS_METHODS.pullRequestsReviewerCandidates,
    WS_METHODS.pullRequestsRequestReviewers,
    WS_METHODS.pullRequestsLabelCandidates,
    WS_METHODS.pullRequestsSetLabels,
  ],
  sourceControl: [
    WS_METHODS.sourceControlLookupRepository,
    WS_METHODS.sourceControlCloneRepository,
    WS_METHODS.sourceControlPublishRepository,
    WS_METHODS.sourceControlSignInStart,
    WS_METHODS.sourceControlSignInWait,
    WS_METHODS.sourceControlSignInCancel,
    WS_METHODS.sourceControlAppAccess,
    WS_METHODS.projectCloneStart,
    WS_METHODS.projectCloneCancel,
    WS_METHODS.projectCloneRetry,
    WS_METHODS.subscribeProjectClones,
  ],
  terminal: [
    WS_METHODS.terminalOpen,
    WS_METHODS.terminalAttach,
    WS_METHODS.terminalObserve,
    WS_METHODS.terminalWrite,
    WS_METHODS.terminalResize,
    WS_METHODS.terminalClear,
    WS_METHODS.terminalClose,
    WS_METHODS.subscribeTerminalMetadata,
  ],
} as const;

/** Phase 3: editing files and documents, search, language servers, the code index and docs. */
const PHASE_THREE_RPCS = {
  fileEditing: [
    WS_METHODS.projectsSearchEntries,
    WS_METHODS.projectsSearchContents,
    WS_METHODS.projectsListIgnoredFiles,
    WS_METHODS.projectsWriteFile,
    WS_METHODS.filesystemBrowse,
    WS_METHODS.filesystemGetMetadata,
    WS_METHODS.documentsPush,
    WS_METHODS.documentsSave,
    WS_METHODS.documentsRecover,
    WS_METHODS.documentsDiscard,
    WS_METHODS.documentsReplaceAll,
    WS_METHODS.documentsUndoReplaceAll,
  ],
  languageServers: [
    WS_METHODS.languageServersSubscribe,
    WS_METHODS.languageServersCheck,
    WS_METHODS.languageServersSession,
    WS_METHODS.languageServersSend,
    WS_METHODS.languageServersProblems,
    WS_METHODS.languageServersRoutes,
    WS_METHODS.languageServersProjectSymbols,
    WS_METHODS.languageServersUndoEdit,
    WS_METHODS.languageServersRestart,
    WS_METHODS.languageServersStop,
    WS_METHODS.languageServersTrustProject,
    WS_METHODS.languageServersRevokeProjectTrust,
    WS_METHODS.languageServersLogs,
    WS_METHODS.languageServersSetTrace,
    WS_METHODS.languageServersToolchains,
    WS_METHODS.languageServersRunContext,
    WS_METHODS.languageServersSettings,
    WS_METHODS.languageServersUpdateSettings,
  ],
  codeIndex: [
    WS_METHODS.codeIndexRebuild,
    WS_METHODS.codeIndexStorage,
    WS_METHODS.codeIndexPrune,
    WS_METHODS.codeIndexClear,
  ],
  projectDocsEditing: [
    WS_METHODS.wikiCodeStatus,
    WS_METHODS.wikiTransform,
    WS_METHODS.wikiAutosave,
    WS_METHODS.wikiDraftPromote,
    WS_METHODS.wikiDraftMove,
    WS_METHODS.wikiMove,
    WS_METHODS.wikiKeepCanvas,
    WS_METHODS.wikiRevertAmendment,
    WS_METHODS.wikiChangeRequestsList,
    WS_METHODS.wikiChangeRequestsGet,
    WS_METHODS.wikiSetChangeRequestStatus,
    WS_METHODS.wikiPublishChangeRequest,
    WS_METHODS.wikiResolveConflicts,
  ],
} as const;

/** Phase 4: previews, devices, issues, change groups, scheduled tasks and linked environments. */
const PHASE_FOUR_RPCS = {
  preview: [
    WS_METHODS.previewOpen,
    WS_METHODS.previewResize,
    WS_METHODS.previewAdjust,
    WS_METHODS.previewClose,
    WS_METHODS.previewList,
    WS_METHODS.previewClearProfile,
    WS_METHODS.previewReportProfiles,
    WS_METHODS.previewReportStatus,
    WS_METHODS.subscribePreviewEvents,
    WS_METHODS.previewStopLocalServer,
    WS_METHODS.subscribeDiscoveredLocalServers,
  ],
  devices: [
    WS_METHODS.deviceConfigure,
    WS_METHODS.deviceList,
    WS_METHODS.deviceTestHost,
    WS_METHODS.deviceEasAccount,
    WS_METHODS.deviceSimlockIdentity,
    WS_METHODS.deviceOpen,
    WS_METHODS.deviceClose,
    WS_METHODS.deviceShutdown,
    WS_METHODS.deviceDetail,
    WS_METHODS.deviceAction,
    WS_METHODS.subscribeDeviceState,
  ],
  issues: [
    WS_METHODS.issuesList,
    WS_METHODS.issuesDetail,
    WS_METHODS.issuesComments,
    WS_METHODS.issuesTemplates,
    WS_METHODS.issuesCandidates,
    WS_METHODS.issuesLinkedThreads,
    WS_METHODS.issuesCreate,
    WS_METHODS.issuesComment,
    WS_METHODS.issuesUpdate,
    WS_METHODS.issuesSetState,
    WS_METHODS.issuesReact,
    WS_METHODS.issueTrackersList,
    WS_METHODS.issueTrackersConnect,
    WS_METHODS.issueTrackersBindProject,
  ],
  changeGroups: [WS_METHODS.changeGroupsList, WS_METHODS.changeGroupsUpdate],
  scheduledTasks: [
    WS_METHODS.scheduledTasksSubscribe,
    WS_METHODS.scheduledTasksUpsert,
    WS_METHODS.scheduledTasksSetEnabled,
    WS_METHODS.scheduledTasksDelete,
    WS_METHODS.scheduledTasksRunNow,
    WS_METHODS.scheduledTasksRotateWebhookToken,
    WS_METHODS.scheduledTasksListWebhookDeliveries,
    WS_METHODS.scheduledTasksGetWebhookDelivery,
  ],
  linkedEnvironments: [
    WS_METHODS.peerLinksList,
    WS_METHODS.peerLinksNames,
    WS_METHODS.peerLinksLink,
    WS_METHODS.peerLinksUnlink,
    WS_METHODS.peerLinksAnswerRequest,
    WS_METHODS.peerLinksSubscribeThread,
    WS_METHODS.peerLinksThreadHistoryPage,
    WS_METHODS.peerLinksThreadItem,
    WS_METHODS.peerLinksPairClient,
    WS_METHODS.peerLinksPairLink,
  ],
  settingsAndAuth: [
    WS_METHODS.serverGetSettings,
    WS_METHODS.serverUpdateSettings,
    WS_METHODS.subscribeAuthAccess,
    WS_METHODS.guestShareCreate,
  ],
} as const;

/**
 * Each phase's RPCs, in manifest order. A phase's schemas are named before the next phase's are
 * added, so appending a phase never renames an earlier `$def`.
 */
const PHASES = [
  ["mvp", MVP_RPCS],
  ["phase1", PHASE_ONE_RPCS],
  ["phase2", PHASE_TWO_RPCS],
  ["phase3", PHASE_THREE_RPCS],
  ["phase4", PHASE_FOUR_RPCS],
] as const;

/** The RPCs a native client needs, in manifest order. */
export const ALMAGIST_RPCS = {
  ...MVP_RPCS,
  ...PHASE_ONE_RPCS,
  ...PHASE_TWO_RPCS,
  ...PHASE_THREE_RPCS,
  ...PHASE_FOUR_RPCS,
};

/** `ALMAGIST_RPCS` grouped by the phase that added each domain. */
export const ALMAGIST_DOMAINS = Object.fromEntries(
  PHASES.map(([phase, groups]) => [phase, groups]),
) as { readonly [P in (typeof PHASES)[number] as P[0]]: P[1] };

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
  // Phase 2-4: pull request diffs, pairing other clients and revoking them.
  "/api/pull-requests/diff",
  "/api/auth/pairing-token",
  "/api/auth/pairing-links/revoke",
  "/api/auth/clients/revoke",
  "/api/auth/clients/revoke-others",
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

const mediaTicketParameter = {
  name: "wsTicket",
  in: "query",
  required: true,
  description: "A `media` ticket from POST /api/auth/websocket-ticket/media.",
  schema: { type: "string" },
};

/**
 * Routes outside `EnvironmentHttpApi` that authenticate with a media ticket, because a WebSocket
 * or an <img> cannot carry headers. Mirrors apps/server/src/preview/ServerBrowserStream.ts and
 * apps/server/src/device/DeviceHubProxy.ts.
 */
const MEDIA_TICKET_PATHS = {
  "/api/preview-stream/ws": {
    get: {
      summary: "Watch and drive a server-hosted preview tab",
      description:
        'A WebSocket upgrade. The server sends the tab as JPEG frames and expects a `{"type":"ack"}` text message after each; input events flow back on the same socket. Without the preview operate scope, or with `interactive=false`, the viewer is read-only. Close code 4404 means the tab is gone; stop reconnecting.',
      security: [],
      parameters: [
        mediaTicketParameter,
        { name: "threadId", in: "query", required: true, schema: { type: "string" } },
        {
          name: "tabId",
          in: "query",
          required: true,
          description: "From preview.open or preview.list.",
          schema: { type: "string" },
        },
        { name: "interactive", in: "query", required: false, schema: { type: "boolean" } },
        { name: "maxWidth", in: "query", required: false, schema: { type: "integer" } },
        { name: "maxHeight", in: "query", required: false, schema: { type: "integer" } },
        { name: "quality", in: "query", required: false, schema: { type: "integer" } },
      ],
      responses: {
        "101": { description: "Switching to the frame stream." },
        "404": textResponse("No threadId or tabId."),
      },
      source: "apps/server/src/preview/ServerBrowserStream.ts",
    },
  },
  "/api/device-hub/{hubPath}": {
    get: {
      summary: "Reach a simulator or emulator through the device hub",
      description:
        "Proxies the device hub under `hubBasePath` from device.open; every method is forwarded, GET is shown. WebSocket upgrades other than /api/devices/ws, and writes to stream mode, stream settings or fold, need the operate scope; the rest need read. `hostId` picks a remote device host. The ticket and hostId are never forwarded.",
      security: [],
      parameters: [
        mediaTicketParameter,
        {
          name: "hubPath",
          in: "path",
          required: true,
          description: "The hub's own path, such as api/devices/ws.",
          schema: { type: "string" },
        },
        { name: "hostId", in: "query", required: false, schema: { type: "string" } },
      ],
      responses: {
        "200": { description: "The hub's response." },
        "404": textResponse("A hub path the proxy does not allow."),
        "405": textResponse("A write to a read-only hub path."),
        "503": textResponse("The device hub is not running."),
      },
      source: "apps/server/src/device/DeviceHubProxy.ts",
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
  // Several exports can share one schema and the first name wins, so iterate in the order Node
  // gives a module namespace (sorted by code unit); bundlers keep declaration order instead.
  const exports = Object.entries(Contracts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [name, value] of exports) {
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
 * Keeps earlier manifests' `$defs` byte for byte as roots are added. `frozenCounts` are root counts,
 * one per earlier manifest: schemas reachable from the first `frozenCounts[i]` roots keep the name
 * (or inlining) they had in manifest `i`, and schemas new to later roots get synthetic names
 * numbered after every earlier one.
 */
function makeAppendOnlyReferencePolicy(
  roots: ReadonlyArray<SchemaAST.AST>,
  frozenCounts: ReadonlyArray<number>,
): SchemaRepresentation.ReferencePolicy {
  const names = contractNames();
  const after = (
    frozen: ReadonlyMap<SchemaAST.AST, string | undefined>,
  ): SchemaRepresentation.ReferencePolicy => {
    let anonymous = [...frozen.values()].filter((name) => name?.startsWith("Shared")).length;
    return ({ ast, occurrences, identifier }) =>
      frozen.has(ast)
        ? frozen.get(ast)
        : (identifier ??
          names.get(ast) ??
          (occurrences > 1 ? `Shared${(anonymous += 1)}` : undefined));
  };
  let frozen = new Map<SchemaAST.AST, string | undefined>();
  for (const count of frozenCounts) {
    const policy = after(frozen);
    const next = new Map<SchemaAST.AST, string | undefined>();
    SchemaRepresentation.toRepresentations(
      roots.slice(0, count) as [SchemaAST.AST, ...Array<SchemaAST.AST>],
      {
        referencePolicy: (input) => {
          const name = policy(input);
          next.set(input.ast, name);
          return name;
        },
      },
    );
    frozen = next;
  }
  return after(frozen);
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
    mediaTicketPaths: MEDIA_TICKET_PATHS,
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
  // Registration order is the first manifest's (its RPCs, then the named roots), then each later
  // phase's, so every earlier `$def` keeps its name.
  const [[, first], ...later] = PHASES;
  const rpcs = describe(Object.values(first).flat());
  const named = Object.entries(NAMED_ROOTS).map(([name, schema]) => ({
    name,
    index: register(schema),
  }));
  const frozenCounts: Array<number> = [];
  for (const [, groups] of later) {
    frozenCounts.push(roots.length);
    rpcs.push(...describe(Object.values(groups).flat()));
  }
  const document = SchemaRepresentation.toJsonSchemaMultiDocument(
    SchemaRepresentation.toRepresentations(roots as [SchemaAST.AST, ...Array<SchemaAST.AST>], {
      referencePolicy: makeAppendOnlyReferencePolicy(roots, frozenCounts),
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
    domains: ALMAGIST_DOMAINS,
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
