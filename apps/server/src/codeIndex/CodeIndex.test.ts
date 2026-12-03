import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  ProjectId,
  type CodeIndexState,
  type CodeLocalGraph,
  type CodeLocalGraphInput,
  type OrchestrationProjectShell,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import type * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import * as ServerConfig from "../config.ts";
import * as OrchestrationEventStore from "../persistence/OrchestrationEventStore.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import * as WikiService from "../wiki/WikiService.ts";
import * as CodeIndex from "./CodeIndex.ts";
import type { WorkerJob } from "./workerProtocol.ts";

const PROJECT = ProjectId.make("project-code-index");

const git = (cwd: string, args: ReadonlyArray<string>) =>
  ProcessRunner.ProcessRunner.pipe(
    Effect.flatMap((runner) =>
      runner.run({
        command: "git",
        args: [
          "-C",
          cwd,
          "-c",
          "user.name=Fixture",
          "-c",
          "user.email=fixture@example.com",
          ...args,
        ],
      }),
    ),
    Effect.map((result) => result.stdout.trim()),
    Effect.provide(ProcessRunner.layer),
    Effect.orDie,
  );

const write = (root: string, files: Readonly<Record<string, string>>) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    for (const [file, content] of Object.entries(files)) {
      yield* fileSystem.makeDirectory(path.dirname(path.join(root, file)), { recursive: true });
      yield* fileSystem.writeFileString(path.join(root, file), content);
    }
  }).pipe(Effect.orDie);

const SOURCES = {
  "src/a.ts": 'import { beta } from "./b.ts";\nexport function alpha() {\n  return beta();\n}\n',
  "src/b.ts": "export function beta() {\n  return 1;\n}\n",
  "src/c.ts": 'import { alpha } from "./a.ts";\nexport const gamma = () => alpha();\n',
};

interface Harness {
  readonly index: CodeIndex.CodeIndex["Service"];
  readonly root: string;
  /** The project's folder: the repository's top level, or the subfolder it was given. */
  readonly project: string;
  /** A fresh folder beside the repository. */
  readonly folder: (name: string) => Effect.Effect<string>;
  /** Every job a worker ran, in order. */
  readonly jobs: Array<WorkerJob>;
  readonly setSettings: (settings: ServerSettings) => Effect.Effect<void>;
  readonly setPolicy: (run: boolean) => Effect.Effect<void>;
  /**
   * Stop the index and start another over the same state, as a server restart does; it registers
   * the repositories once `registering` completes.
   */
  readonly restart: (
    registering: Deferred.Deferred<void>,
  ) => Effect.Effect<
    CodeIndex.CodeIndex["Service"],
    never,
    NodeServices.NodeServices | Digest.Digest
  >;
  /** Hold the next delete job until `release` runs; `held` waits until it is held. */
  readonly holdNextDelete: Effect.Effect<{
    readonly held: Effect.Effect<void>;
    readonly release: Effect.Effect<void>;
  }>;
}

/** The index over a real repository, real git and the real worker, with its data in a temp dir. */
const withIndex = <A, E>(
  options: {
    readonly files: Readonly<Record<string, string>>;
    readonly settings?: ServerSettings;
    readonly run?: boolean;
    /** The project's folder inside the repository; its top level by default. */
    readonly project?: string;
  },
  body: (
    harness: Harness,
  ) => Effect.Effect<A, E, Scope.Scope | NodeServices.NodeServices | Digest.Digest>,
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const baseDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-code-index-base-" });
    const scratch = yield* fileSystem.realPath(
      yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-code-index-repo-" }),
    );
    const folder = (name: string) => Effect.succeed(path.join(scratch, name));
    const root = path.join(scratch, "repo");
    const project = options.project === undefined ? root : path.join(root, options.project);
    yield* fileSystem.makeDirectory(root);
    yield* git(root, ["init", "--quiet", "--initial-branch=main"]);
    yield* write(root, options.files);
    yield* git(root, ["add", "."]);
    yield* git(root, ["commit", "--quiet", "-m", "Sources"]);

    const settings = yield* Ref.make(options.settings ?? DEFAULT_SERVER_SETTINGS);
    const settingsChanges = yield* PubSub.unbounded<ServerSettings>();
    const policy = yield* Ref.make(options.run ?? true);
    const jobs: Array<WorkerJob> = [];

    let hold: {
      readonly held: Deferred.Deferred<void>;
      readonly release: Deferred.Deferred<void>;
    } | null = null;

    const services = (registering: Effect.Effect<void>) =>
      Layer.mergeAll(
        Layer.mock(ProjectService.ProjectService)({
          listShells: () =>
            Effect.succeed([
              {
                id: PROJECT,
                title: "Repo",
                workspaceRoot: project,
              } as unknown as OrchestrationProjectShell,
            ]),
        }),
        Layer.mock(WikiService.WikiService)({ useCodeFacts: () => Effect.void }),
        Layer.mock(ServerSettingsService.ServerSettingsService)({
          getSettings: Ref.get(settings),
          subscribeChanges: Effect.succeed(Stream.fromPubSub(settingsChanges)),
        }),
        Layer.mock(BackgroundPolicy.BackgroundPolicy)({
          shouldRunOpportunisticWork: Ref.get(policy),
        }),
        // The index registers its repositories after reading this.
        Layer.mock(OrchestrationEventStore.OrchestrationEventStore)({
          latestApplicationSequence: registering.pipe(Effect.as(0)),
          streamProjectedApplicationEvents: () => Stream.never,
        }),
        GitVcsDriver.layer.pipe(
          Layer.provide(VcsProcess.layer),
          Layer.provide(NodeCrypto.layer),
          Layer.provideMerge(ServerConfig.layerTest(baseDir, baseDir)),
        ),
      );
    const open = (registering: Effect.Effect<void>) =>
      Effect.gen(function* () {
        const command = yield* CodeIndex.workerCommand();
        assert.isNotNull(command);
        const runWorker = yield* CodeIndex.makeWorkerRunner(command!);
        return yield* CodeIndex.make({
          runWorker: (job, onOutput) => {
            jobs.push(job);
            const gate = job.op === "delete" ? hold : null;
            if (gate !== null) hold = null;
            const waited =
              gate === null
                ? Effect.void
                : Deferred.succeed(gate.held, undefined).pipe(
                    Effect.andThen(Deferred.await(gate.release)),
                  );
            return waited.pipe(Effect.andThen(runWorker(job, onOutput)));
          },
        });
      }).pipe(Effect.provide(services(registering)));
    const outer = yield* Effect.scope;
    let running = yield* Scope.fork(outer);
    const index = yield* open(Effect.void).pipe(Scope.provide(running));
    return yield* body({
      index,
      root,
      project,
      folder,
      jobs,
      setSettings: (next) =>
        Ref.set(settings, next).pipe(Effect.andThen(PubSub.publish(settingsChanges, next))),
      // The index re-reads the policy on its one-minute head check.
      setPolicy: (run) => Ref.set(policy, run).pipe(Effect.andThen(TestClock.adjust("1 minute"))),
      restart: (registering) =>
        Effect.gen(function* () {
          yield* Scope.close(running, Exit.void);
          running = yield* Scope.fork(outer);
          return yield* open(Deferred.await(registering)).pipe(Scope.provide(running));
        }).pipe(Effect.orDie),
      holdNextDelete: Effect.gen(function* () {
        const gate = { held: yield* Deferred.make<void>(), release: yield* Deferred.make<void>() };
        hold = gate;
        return {
          held: Deferred.await(gate.held),
          release: Deferred.succeed(gate.release, undefined).pipe(Effect.asVoid),
        };
      }),
    });
  }).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)));

/** Wait for the project's index to reach a state, from the status stream. */
const reach = (index: CodeIndex.CodeIndex["Service"], state: CodeIndexState) =>
  index.subscribe.pipe(
    Stream.filter((status) => status.projectId === PROJECT && status.state === state),
    Stream.take(1),
    Stream.runHead,
    Effect.map((status) => {
      assert.isTrue(status._tag === "Some");
      return status._tag === "Some" ? status.value : null;
    }),
  );

const parsedPaths = (job: WorkerJob | undefined) =>
  job?.op === "parse" ? job.files.map((file) => file.path).toSorted() : [];

const graphInput = (
  cwd: string,
  path: string,
  overrides: Partial<CodeLocalGraphInput> = {},
): CodeLocalGraphInput => ({
  projectId: PROJECT,
  cwd,
  roots: [path],
  depth: 1,
  uses: true,
  usedBy: true,
  dependencies: false,
  level: "file",
  expandedContents: [],
  collapsedContents: [],
  expandedNeighbours: [],
  ...overrides,
});

/** A worktree on a new branch `feature` with `b.ts` changed and `d.ts` added, both committed. */
const featureWorktree = (harness: Harness) =>
  Effect.gen(function* () {
    const worktree = yield* harness.folder("feature");
    yield* git(harness.root, ["worktree", "add", "--quiet", "-b", "feature", worktree]);
    yield* write(worktree, {
      "src/b.ts":
        "export function beta() {\n  return 2;\n}\nexport function onlyOnBranch() {\n  return 3;\n}\n",
      "src/d.ts": 'import { onlyOnBranch } from "./b.ts";\nexport const delta = onlyOnBranch();\n',
    });
    yield* git(worktree, ["add", "."]);
    yield* git(worktree, ["commit", "--quiet", "-m", "Feature"]);
    return worktree;
  });

it.effect("builds the repository once, then parses only the file versions a checkout adds", () =>
  withIndex({ files: SOURCES }, (harness) =>
    Effect.gen(function* () {
      const ready = yield* reach(harness.index, "ready");
      assert.strictEqual(ready?.files, 3);
      assert.strictEqual(ready?.totalFiles, 3);
      assert.deepStrictEqual(ready?.languages, ["TypeScript"]);
      assert.deepStrictEqual(parsedPaths(harness.jobs[0]), ["src/a.ts", "src/b.ts", "src/c.ts"]);

      const worktree = yield* featureWorktree(harness);
      // Uncommitted, so read from disk and keyed by its own hash.
      yield* write(worktree, { "src/c.ts": "export const gamma = 3;\n" });
      yield* harness.index.outline({ projectId: PROJECT, cwd: worktree, path: "src" });
      const topUp = harness.jobs[1];
      assert.deepStrictEqual(parsedPaths(topUp), ["src/b.ts", "src/c.ts", "src/d.ts"]);
      assert.isTrue(
        topUp?.op === "parse" &&
          topUp.files.every((file) => (file.path === "src/c.ts") === (file.disk !== null)),
      );

      // Asking again, or asking about the repository's own checkout, parses nothing.
      yield* harness.index.outline({ projectId: PROJECT, cwd: worktree, path: "src" });
      yield* harness.index.outline({ projectId: PROJECT, cwd: harness.root, path: "src" });
      assert.strictEqual(harness.jobs.length, 2);
    }),
  ),
);

it.effect("answers each checkout from the one shared store", () =>
  withIndex({ files: SOURCES }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const worktree = yield* featureWorktree(harness);

      const onBranch = yield* harness.index.find({
        projectId: PROJECT,
        cwd: worktree,
        name: "onlyOnBranch",
      });
      assert.deepStrictEqual(
        onBranch.definitions.map((definition) => [definition.path, definition.line]),
        [["src/b.ts", 4]],
      );
      assert.deepStrictEqual(
        onBranch.uses.map((use) => [use.path, use.line, use.kind, use.resolution]),
        [
          ["src/d.ts", 1, "imports", "exact"],
          ["src/d.ts", 2, "calls", "exact"],
        ],
      );
      const onMain = yield* harness.index
        .find({ projectId: PROJECT, cwd: harness.root, name: "onlyOnBranch" })
        .pipe(Effect.flip);
      assert.strictEqual(onMain.reason, "not-found");

      const beta = yield* harness.index.find({
        projectId: PROJECT,
        cwd: harness.root,
        name: "beta",
      });
      assert.deepStrictEqual(
        beta.uses.map((use) => [use.path, use.line, use.from, use.kind]),
        [
          ["src/a.ts", 1, null, "imports"],
          ["src/a.ts", 3, "alpha", "calls"],
        ],
      );
      const outline = yield* harness.index.outline({
        projectId: PROJECT,
        cwd: worktree,
        path: "src/b.ts",
      });
      assert.deepStrictEqual(
        outline.files[0]?.symbols.map((symbol) => [symbol.name, symbol.kind, symbol.exported]),
        [
          ["beta", "function", true],
          ["onlyOnBranch", "function", true],
        ],
      );
    }),
  ),
);

it.effect("marks files changed on the branch and uncommitted ones", () =>
  withIndex({ files: SOURCES }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const worktree = yield* featureWorktree(harness);
      yield* write(worktree, {
        "src/c.ts": 'import { alpha } from "./a.ts";\nexport const gamma = () => alpha() + 1;\n',
      });
      const graph = yield* harness.index.localGraph(graphInput(worktree, "src/a.ts"));
      assert.deepStrictEqual(
        graph.nodes.map((node) => [node.id, node.depth, node.changed]),
        [
          ["src/a.ts", 0, null],
          ["src/b.ts", 1, "branch"],
          ["src/c.ts", 1, "uncommitted"],
        ],
      );
      assert.deepStrictEqual(
        graph.links.map((link) => [link.from, link.to, link.line, link.text]),
        [
          ["src/a.ts", "src/b.ts", 1, 'import { beta } from "./b.ts";'],
          ["src/c.ts", "src/a.ts", 1, 'import { alpha } from "./a.ts";'],
        ],
      );
      assert.isFalse(graph.usedByPending);
    }),
  ),
);

/** A monorepo whose project is `apps/server`, importing a package and imported from beside it. */
const MONOREPO = {
  "apps/server/package.json": '{ "name": "@fixture/server" }\n',
  "apps/server/src/main.ts":
    'import { helper } from "./helper.ts";\nimport { shared } from "@fixture/shared";\nexport const main = () => helper() + shared();\n',
  "apps/server/src/helper.ts": "export function helper() {\n  return 1;\n}\n",
  "apps/web/src/view.ts":
    'import { helper } from "../../server/src/helper.ts";\nexport const view = helper();\n',
  "packages/shared/package.json":
    '{ "name": "@fixture/shared", "exports": { ".": "./src/index.ts" } }\n',
  "packages/shared/src/index.ts": "export function shared() {\n  return 2;\n}\n",
};

it.effect("answers a project in a subfolder in paths relative to its folder", () =>
  withIndex({ files: MONOREPO, project: "apps/server" }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const cwd = harness.project;
      const sharedEntry = "../../packages/shared/src/index.ts";

      const usedBy = yield* harness.index.localGraph(graphInput(cwd, "src/helper.ts"));
      assert.deepStrictEqual(usedBy.roots, ["src/helper.ts"]);
      assert.deepStrictEqual(
        usedBy.nodes.map((node) => [node.id, node.path, node.outsideProject ?? false]),
        [
          ["src/helper.ts", "src/helper.ts", false],
          ["../web/src/view.ts", "../web/src/view.ts", true],
          ["src/main.ts", "src/main.ts", false],
        ],
      );
      assert.deepStrictEqual(
        usedBy.links.map((link) => [link.from, link.to]),
        [
          ["../web/src/view.ts", "src/helper.ts"],
          ["src/main.ts", "src/helper.ts"],
        ],
      );
      const uses = yield* harness.index.localGraph(
        graphInput(cwd, "./src/main.ts", { usedBy: false }),
      );
      assert.deepStrictEqual(
        uses.nodes.map((node) => [node.id, node.kind, node.path, node.outsideProject ?? false]),
        [
          ["src/main.ts", "file", "src/main.ts", false],
          ["@fixture/shared", "package", sharedEntry, true],
          ["src/helper.ts", "file", "src/helper.ts", false],
        ],
      );

      const outline = yield* harness.index.outline({ projectId: PROJECT, cwd, path: "src" });
      assert.deepStrictEqual(
        outline.files.map((file) => [file.path, file.symbols.map((symbol) => symbol.path)]),
        [
          ["src/helper.ts", ["src/helper.ts"]],
          ["src/main.ts", ["src/main.ts"]],
        ],
      );
      const beside = yield* harness.index.outline({
        projectId: PROJECT,
        cwd,
        path: "../../packages/shared",
      });
      assert.deepStrictEqual(
        beside.files.map((file) => file.path),
        [sharedEntry],
      );

      const helper = yield* harness.index.find({ projectId: PROJECT, cwd, name: "helper" });
      assert.deepStrictEqual(
        helper.definitions.map((definition) => definition.path),
        ["src/helper.ts"],
      );
      const byPart = yield* harness.index.symbols({ projectId: PROJECT, cwd, query: "HELP" });
      assert.deepStrictEqual(
        byPart.symbols.map((symbol) => [symbol.name, symbol.path]),
        [["helper", "src/helper.ts"]],
      );
      assert.deepStrictEqual(helper.uses.map((use) => [use.path, use.line, use.kind]).toSorted(), [
        ["../web/src/view.ts", 1, "imports"],
        ["../web/src/view.ts", 2, "calls"],
        ["src/main.ts", 1, "imports"],
        ["src/main.ts", 3, "calls"],
      ]);
      const scoped = yield* harness.index.find({
        projectId: PROJECT,
        cwd,
        name: "shared",
        path: "../../packages",
      });
      assert.deepStrictEqual(
        scoped.definitions.map((definition) => definition.path),
        [sharedEntry],
      );

      const mapped = yield* harness.index.map({ projectId: PROJECT, cwd, paths: ["src"] });
      assert.deepStrictEqual(
        mapped.files.map((file) => file.path),
        ["src/helper.ts", "src/main.ts"],
      );
      assert.deepStrictEqual(
        mapped.links.map((link) => [link.from, link.to]),
        [["src/main.ts", "src/helper.ts"]],
      );
      assert.deepStrictEqual(
        mapped.outside.map((entry) => [entry.path, entry.direction]).toSorted(),
        [
          ["../../packages/shared/src/index.ts", "uses"],
          ["../web/src/view.ts", "usedBy"],
        ],
      );

      yield* write(harness.root, {
        "apps/server/src/helper.ts":
          'import { shared } from "@fixture/shared";\nexport function helper() {\n  return shared();\n}\n',
      });
      const changed = yield* harness.index.changes({ projectId: PROJECT, cwd, from: "HEAD" });
      assert.deepStrictEqual(changed.files, [{ path: "src/helper.ts", change: "modified" }]);
      assert.deepStrictEqual(
        changed.symbols.map((entry) => [entry.change, entry.symbol.path, entry.symbol.name]),
        [["changed", "src/helper.ts", "helper"]],
      );
      assert.deepStrictEqual(
        changed.links.map((link) => [link.change, link.from, link.to]),
        [["made", "src/helper.ts#helper", `${sharedEntry}#shared`]],
      );

      // From the repository's top level, the same checkout answers in repository paths.
      const control = yield* harness.index.localGraph(
        graphInput(harness.root, "apps/server/src/helper.ts"),
      );
      assert.deepStrictEqual(
        control.nodes.map((node) => [node.id, node.outsideProject ?? false]),
        [
          ["apps/server/src/helper.ts", false],
          ["@fixture/shared", false],
          ["apps/server/src/main.ts", false],
          ["apps/web/src/view.ts", false],
        ],
      );
      const rootOutline = yield* harness.index.outline({
        projectId: PROJECT,
        cwd: harness.root,
        path: "packages",
      });
      assert.deepStrictEqual(
        rootOutline.files.map((file) => file.path),
        ["packages/shared/src/index.ts"],
      );
    }),
  ),
);

it.effect("reads a vendored package.json as vendored code, not a package of the repository", () =>
  withIndex(
    {
      files: {
        "src/app.ts": 'import * as Effect from "effect/Effect";\nexport const app = Effect;\n',
        ".repos/effect-smol/packages/effect/package.json":
          '{ "name": "effect", "exports": { "./*": "./src/*.ts" } }\n',
        ".repos/effect-smol/packages/effect/src/Effect.ts": "export const succeed = 1;\n",
      },
    },
    (harness) =>
      Effect.gen(function* () {
        yield* reach(harness.index, "ready");
        const graph = yield* harness.index.localGraph(
          graphInput(harness.root, "src/app.ts", { dependencies: true }),
        );
        assert.deepStrictEqual(
          graph.nodes.map((node) => [node.id, node.kind]),
          [
            ["src/app.ts", "file"],
            ["dependency:effect", "dependency"],
          ],
        );
      }),
  ),
);

/**
 * A web app importing through its tsconfig `paths` and its package.json `imports`, and a CLI whose
 * tsconfig takes its `paths` from the repository's base config.
 */
const ALIASED = {
  "tsconfig.base.json":
    '{\n  // Every app extends this.\n  "compilerOptions": { "paths": { "@shared/*": ["./packages/shared/src/*"] }, },\n}\n',
  "apps/web/tsconfig.json":
    '{ "extends": "../../tsconfig.base.json", "compilerOptions": { "paths": { "~/*": ["./src/*"] } } }\n',
  "apps/web/package.json":
    '{ "name": "@fixture/web", "imports": { "#lib/*": "./src/lib/*.ts" } }\n',
  "apps/web/src/main.ts":
    'import { arrange } from "~/panes/arrangement";\nimport { tree } from "~/panes/tree.js";\nimport { util } from "#lib/util";\nimport "~/app.css";\nexport const main = () => arrange() + tree() + util();\n',
  "apps/web/src/panes/arrangement.ts": "export function arrange() {\n  return 1;\n}\n",
  "apps/web/src/panes/tree.ts": "export function tree() {\n  return 2;\n}\n",
  "apps/web/src/lib/util.ts": "export function util() {\n  return 3;\n}\n",
  "apps/cli/tsconfig.json": '{ "extends": "../../tsconfig.base.json" }\n',
  "apps/cli/src/run.ts":
    'import { words } from "@shared/strings";\nexport const run = () => words();\n',
  "packages/shared/src/strings.ts": "export function words() {\n  return 4;\n}\n",
};

it.effect("resolves imports through tsconfig paths and package.json imports", () =>
  withIndex({ files: ALIASED }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const uses = yield* harness.index.localGraph(
        graphInput(harness.root, "apps/web/src/main.ts", { usedBy: false, dependencies: true }),
      );
      assert.deepStrictEqual(
        uses.nodes.map((node) => [node.id, node.kind]),
        [
          ["apps/web/src/main.ts", "file"],
          ["apps/web/src/lib/util.ts", "file"],
          ["apps/web/src/panes/arrangement.ts", "file"],
          ["apps/web/src/panes/tree.ts", "file"],
        ],
      );
      assert.isTrue(uses.links.every((link) => link.resolution === "exact"));

      const usedBy = yield* harness.index.localGraph(
        graphInput(harness.root, "apps/web/src/panes/arrangement.ts", { uses: false }),
      );
      assert.deepStrictEqual(
        usedBy.links.map((link) => [link.from, link.to, link.line]),
        [["apps/web/src/main.ts", "apps/web/src/panes/arrangement.ts", 1]],
      );

      const words = yield* harness.index.find({
        projectId: PROJECT,
        cwd: harness.root,
        name: "words",
      });
      assert.deepStrictEqual(
        words.uses.map((use) => [use.path, use.line, use.kind, use.resolution]),
        [
          ["apps/cli/src/run.ts", 1, "imports", "exact"],
          ["apps/cli/src/run.ts", 2, "calls", "exact"],
        ],
      );
    }),
  ),
);

/** Two Dune libraries, a Gospel stub that shares a library's name, and Dune's build copy. */
const OCAML = {
  "ocaml/ffi/dune": "(library (name ffi))\n",
  "ocaml/ffi/scene.mli":
    "(** Encodes a scene. *)\nval encode : int -> string\n(*@ s = encode n *)\n",
  "ocaml/ffi/scene.ml": "let encode n = string_of_int n\n",
  "ocaml/ui/dune": "(library (name ui) (libraries ffi))\n",
  "ocaml/ui/view.ml": "open Ffi\n\nlet draw n = Scene.encode n\nlet title n = Ffi.Scene.encode n\n",
  "verify/stubs/ffi.mli": "val encode : int -> string\n",
  "_build/default/ocaml/ui/view.ml": "let draw n = Scene.encode n\n",
};

it.effect("links OCaml by module paths to a module's .ml and .mli, and never reads _build", () =>
  withIndex({ files: OCAML }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const uses = yield* harness.index.localGraph(
        graphInput(harness.root, "ocaml/ui/view.ml", { usedBy: false }),
      );
      // `open Ffi` opens the library's folder, not the stub named `ffi.mli`.
      assert.deepStrictEqual(
        uses.nodes.map((node) => node.id),
        ["ocaml/ui/view.ml", "ocaml/ffi/scene.ml", "ocaml/ffi/scene.mli"],
      );
      assert.deepStrictEqual(
        uses.links.map((link) => [link.to, link.resolution]),
        [
          ["ocaml/ffi/scene.ml", "exact"],
          ["ocaml/ffi/scene.mli", "exact"],
        ],
      );

      const encode = yield* harness.index.find({
        projectId: PROJECT,
        cwd: harness.root,
        name: "encode",
      });
      assert.deepStrictEqual(
        encode.definitions.map((definition) => [definition.path, definition.signature]),
        [
          ["ocaml/ffi/scene.ml", "let encode n"],
          ["ocaml/ffi/scene.mli", "val encode : int -> string"],
          ["verify/stubs/ffi.mli", "val encode : int -> string"],
        ],
      );
      // `Scene.encode` after `open Ffi`, and `Ffi.Scene.encode`, land on the module's .ml and .mli.
      assert.deepStrictEqual(
        encode.uses.map((use) => [use.path, use.line, use.from, use.kind, use.resolution]),
        [
          ["ocaml/ui/view.ml", 3, "draw", "calls", "overload"],
          ["ocaml/ui/view.ml", 4, "title", "calls", "overload"],
        ],
      );
    }),
  ),
);

const crowd = (() => {
  const files: Record<string, string> = {
    "lib/target.ts": 'import { other } from "./other.ts";\nexport const target = other;\n',
    "lib/other.ts": "export const other = 1;\n",
    "lib/target.test.ts": 'import { target } from "./target.ts";\nexport const checked = target;\n',
  };
  for (let index = 0; index < 45; index += 1) {
    files[`users/u${index}.ts`] =
      `import { target } from "../lib/target.ts";\nexport const u${index} = target;\n`;
  }
  return files;
})();

it.effect("folds a crowded ring by folder, keeps tests, and opens the folders asked for", () =>
  withIndex({ files: crowd }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const folded = yield* harness.index.localGraph(graphInput(harness.root, "lib/target.ts"));
      assert.deepStrictEqual(
        folded.nodes.map((node) => [node.id, node.kind, node.test, node.files]),
        [
          ["lib/target.ts", "file", false, null],
          ["lib/other.ts", "file", false, null],
          ["lib/target.test.ts", "file", true, null],
          ["users", "folder", false, 45],
        ],
      );
      assert.deepStrictEqual(
        folded.links.find((link) => link.from === "users"),
        { from: "users", to: "lib/target.ts", line: null, text: null, resolution: "exact" },
      );

      const opened = yield* harness.index.localGraph(
        graphInput(harness.root, "lib/target.ts", { expandedContents: ["users"] }),
      );
      assert.strictEqual(opened.nodes.filter((node) => node.id.startsWith("users/")).length, 45);
      assert.isFalse(opened.nodes.some((node) => node.kind === "folder"));
    }),
  ),
);

/**
 * 269 importers of `lib/target.ts` over nested folders, one alone in its folder, three at the top;
 * 45 more import `apps/desktop/src/d0.ts` from a folder below it.
 */
const sprawl = (() => {
  const files: Record<string, string> = { "lib/target.ts": "export const target = 1;\n" };
  const add = (folder: string, prefix: string, count: number, imported = "lib/target.ts") => {
    const up = folder === "" ? "./" : "../".repeat(folder.split("/").length);
    for (let index = 0; index < count; index += 1) {
      const file = `${folder === "" ? "" : `${folder}/`}${prefix}${index}.ts`;
      files[file] = `import * as imported from "${up}${imported}";\nexport const v = imported;\n`;
    }
  };
  add("apps/desktop/src", "d", 10);
  add("apps/desktop/src/app", "e", 10);
  add("apps/web/src", "w", 5);
  add("apps/web/src/components", "c", 30);
  add("apps/web/src/hooks", "h", 10);
  for (let index = 0; index < 10; index += 1) add(`packages/p${index}/src`, "f", 20);
  add("packages/solo/src", "s", 1);
  add("", "r", 3);
  add("apps/desktop/src/app/deep", "x", 45, "apps/desktop/src/d0.ts");
  return files;
})();

/** Folder groups drawn inside another drawn folder group. */
const nestedFolders = (nodes: ReadonlyArray<{ readonly id: string; readonly kind: string }>) => {
  const folders = nodes.filter((node) => node.kind === "folder").map((node) => node.id);
  return folders.filter((inner) => folders.some((outer) => inner.startsWith(`${outer}/`)));
};

it.effect("folds a crowded side at the one finest folder level that fits", () =>
  withIndex({ files: sprawl }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const folded = yield* harness.index.localGraph(graphInput(harness.root, "lib/target.ts"));
      const ring = folded.nodes.filter((node) => node.depth === 1);
      assert.deepStrictEqual(nestedFolders(ring), []);
      assert.deepStrictEqual(
        ring.map((node) => [node.id, node.kind, node.files]),
        [
          ["apps/desktop/src", "folder", 20],
          ["apps/web/src", "folder", 45],
          ...Array.from({ length: 10 }, (_, index) => [`packages/p${index}/src`, "folder", 20]),
          ["packages/solo/src/s0.ts", "file", null],
          ["r0.ts", "file", null],
          ["r1.ts", "file", null],
          ["r2.ts", "file", null],
        ],
      );
      assert.deepStrictEqual(
        folded.links.find((link) => link.from === "apps/desktop/src"),
        {
          from: "apps/desktop/src",
          to: "lib/target.ts",
          line: null,
          text: null,
          resolution: "exact",
        },
      );

      // An opened folder past the limit folds again below itself.
      const web = yield* harness.index.localGraph(
        graphInput(harness.root, "lib/target.ts", { expandedContents: ["apps/web/src"] }),
      );
      const inWeb = web.nodes.filter((node) => node.id.startsWith("apps/web/src/"));
      assert.deepStrictEqual(
        inWeb.map((node) => [node.id, node.kind, node.files]),
        [
          ["apps/web/src/components", "folder", 30],
          ["apps/web/src/hooks", "folder", 10],
          ...Array.from({ length: 5 }, (_, index) => [`apps/web/src/w${index}.ts`, "file", null]),
        ],
      );
      assert.isFalse(web.nodes.some((node) => node.id === "apps/web/src"));
      assert.deepStrictEqual(nestedFolders(web.nodes), []);

      const components = yield* harness.index.localGraph(
        graphInput(harness.root, "lib/target.ts", {
          expandedContents: ["apps/web/src", "apps/web/src/components"],
        }),
      );
      const shown = components.nodes.filter((node) =>
        node.id.startsWith("apps/web/src/components/"),
      );
      assert.strictEqual(shown.length, 30);
      assert.isTrue(shown.every((node) => node.kind === "file"));

      // The second ring folds its own way, but a folder inside one the first ring drew joins it.
      const deeper = yield* harness.index.localGraph(
        graphInput(harness.root, "lib/target.ts", { depth: 2 }),
      );
      assert.deepStrictEqual(nestedFolders(deeper.nodes), []);
      assert.deepStrictEqual(
        deeper.nodes
          .filter((node) => node.id.startsWith("apps/desktop/"))
          .map((node) => [node.id, node.depth, node.files]),
        [["apps/desktop/src", 1, 65]],
      );
    }),
  ),
);

/** Two workspace packages: the app's entry imports two files of its own and the library. */
const PACKAGES = {
  "packages/app/package.json": '{ "name": "@fixture/app" }\n',
  "packages/app/src/main.ts":
    'import { a } from "./util/a.ts";\nimport { b } from "./util/b.ts";\nimport { lib } from "@fixture/lib";\nexport const main = () => a() + b() + lib();\n',
  "packages/app/src/util/a.ts": "export function a() {\n  return 1;\n}\n",
  "packages/app/src/util/b.ts":
    'import { a } from "./a.ts";\nexport function b() {\n  return a();\n}\n',
  "packages/lib/package.json": '{ "name": "@fixture/lib", "exports": { ".": "./src/index.ts" } }\n',
  "packages/lib/src/index.ts": "export function lib() {\n  return 2;\n}\n",
};

const shape = (graph: CodeLocalGraph) => ({
  nodes: graph.nodes.map((node) => [node.id, node.kind, node.parent, node.files]),
  clusters: graph.clusters.map((cluster) => [cluster.id, cluster.kind, cluster.parent]),
  links: graph.links.map((link) => [link.from, link.to]),
});

it.effect("rolls imports up to folders and modules, and opens the ones asked for in place", () =>
  withIndex({ files: PACKAGES }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const root = "packages/app/src/main.ts";
      const folders = yield* harness.index.localGraph(
        graphInput(harness.root, root, { level: "directory" }),
      );
      assert.deepStrictEqual(shape(folders), {
        nodes: [
          ["packages/app/src", "folder", null, 1],
          ["@fixture/lib", "package", null, null],
          ["packages/app/src/util", "folder", null, 2],
        ],
        clusters: [],
        links: [
          ["packages/app/src", "@fixture/lib"],
          ["packages/app/src", "packages/app/src/util"],
        ],
      });
      assert.deepStrictEqual(folders.roots, ["packages/app/src"]);

      const opened = yield* harness.index.localGraph(
        graphInput(harness.root, root, {
          level: "directory",
          expandedContents: ["packages/app/src/util"],
        }),
      );
      assert.deepStrictEqual(shape(opened), {
        nodes: [
          ["packages/app/src", "folder", null, 1],
          ["@fixture/lib", "package", null, null],
          ["packages/app/src/util/a.ts", "file", "packages/app/src/util", null],
          ["packages/app/src/util/b.ts", "file", "packages/app/src/util", null],
        ],
        clusters: [["packages/app/src/util", "folder", null]],
        links: [
          ["packages/app/src", "@fixture/lib"],
          ["packages/app/src", "packages/app/src/util/a.ts"],
          ["packages/app/src", "packages/app/src/util/b.ts"],
          ["packages/app/src/util/b.ts", "packages/app/src/util/a.ts"],
        ],
      });

      // A module is the workspace package: the app's three files are one node.
      const modules = yield* harness.index.localGraph(
        graphInput(harness.root, root, { level: "module" }),
      );
      assert.deepStrictEqual(shape(modules), {
        nodes: [
          ["module:packages/app", "module", null, 3],
          ["@fixture/lib", "package", null, null],
        ],
        clusters: [],
        links: [["module:packages/app", "@fixture/lib"]],
      });

      // Closing a folder at the file level folds its files into it.
      const closed = yield* harness.index.localGraph(
        graphInput(harness.root, root, { collapsedContents: ["packages/app/src/util"] }),
      );
      assert.deepStrictEqual(shape(closed).nodes, [
        ["packages/app/src/main.ts", "file", null, null],
        ["@fixture/lib", "package", null, null],
        ["packages/app/src/util", "folder", null, 2],
      ]);
    }),
  ),
);

/** A class whose method calls a helper, and a caller of the class. */
const CLASSES = {
  ...SOURCES,
  "src/helper.ts": "export function helper() {\n  return 1;\n}\n",
  "src/shape.ts":
    'import { helper } from "./helper.ts";\nexport class Shape {\n  area() {\n    return helper();\n  }\n  name() {\n    return "shape";\n  }\n}\n',
  "src/use.ts":
    'import { Shape } from "./shape.ts";\nexport function measure() {\n  return new Shape().area();\n}\n',
};

it.effect("opens files into their definitions and links them by their uses", () =>
  withIndex({ files: CLASSES }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const symbols = yield* harness.index.localGraph(
        graphInput(harness.root, "src/a.ts", { level: "symbol" }),
      );
      assert.deepStrictEqual(shape(symbols), {
        nodes: [
          ["src/a.ts#alpha", "symbol", "src/a.ts", null],
          ["src/b.ts#beta", "symbol", "src/b.ts", null],
          ["src/c.ts#gamma", "symbol", "src/c.ts", null],
        ],
        clusters: [
          ["src/a.ts", "file", null],
          ["src/b.ts", "file", null],
          ["src/c.ts", "file", null],
        ],
        links: [
          ["src/a.ts#alpha", "src/b.ts#beta"],
          ["src/c.ts#gamma", "src/a.ts#alpha"],
        ],
      });
      assert.deepStrictEqual(
        symbols.nodes.map((node) => [node.id, node.root, node.symbol?.line]),
        [
          ["src/a.ts#alpha", true, 2],
          ["src/b.ts#beta", false, 1],
          ["src/c.ts#gamma", false, 2],
        ],
      );

      // At the file level one file opens; its neighbours' links end at its definitions.
      const one = yield* harness.index.localGraph(
        graphInput(harness.root, "src/a.ts", { expandedContents: ["src/a.ts"] }),
      );
      assert.deepStrictEqual(shape(one).links, [
        ["src/a.ts#alpha", "src/b.ts"],
        ["src/c.ts", "src/a.ts#alpha"],
      ]);
      assert.deepStrictEqual(
        one.links.map((link) => link.line),
        [null, null],
      );

      // At the member level a class opens into its methods; a closed file stays one node.
      const members = yield* harness.index.localGraph(
        graphInput(harness.root, "src/shape.ts", {
          level: "member",
          collapsedContents: ["src/use.ts"],
        }),
      );
      assert.deepStrictEqual(shape(members), {
        nodes: [
          ["src/shape.ts#Shape.area", "symbol", "src/shape.ts#Shape", null],
          ["src/shape.ts#Shape.name", "symbol", "src/shape.ts#Shape", null],
          ["src/helper.ts#helper", "symbol", "src/helper.ts", null],
          ["src/use.ts", "file", null, null],
        ],
        clusters: [
          ["src/helper.ts", "file", null],
          ["src/shape.ts", "file", null],
          ["src/shape.ts#Shape", "symbol", "src/shape.ts"],
        ],
        links: [
          ["src/shape.ts#Shape.area", "src/helper.ts#helper"],
          ["src/use.ts", "src/shape.ts#Shape"],
          ["src/use.ts", "src/shape.ts#Shape.area"],
        ],
      });
    }),
  ),
);

it.effect(
  "grows from several roots, keeps depth 0 to the links between them, and says what it lacks",
  () =>
    withIndex({ files: CLASSES }, (harness) =>
      Effect.gen(function* () {
        yield* reach(harness.index, "ready");
        const graph = yield* harness.index.localGraph({
          ...graphInput(harness.root, "src/a.ts", { depth: 0 }),
          roots: ["src/a.ts", "src/c.ts", "src/missing.ts", "src/a.ts#nothing"],
        });
        assert.deepStrictEqual(shape(graph), {
          nodes: [
            ["src/a.ts", "file", null, null],
            ["src/c.ts", "file", null, null],
          ],
          clusters: [],
          links: [["src/c.ts", "src/a.ts"]],
        });
        assert.deepStrictEqual(graph.roots, ["src/a.ts", "src/c.ts"]);
        assert.deepStrictEqual(graph.unknown, ["src/missing.ts", "src/a.ts#nothing"]);

        // A definition as a root shows alone in its file, with what it links to.
        const one = yield* harness.index.localGraph({
          ...graphInput(harness.root, "src/a.ts", { depth: 0, level: "symbol" }),
          roots: ["src/shape.ts#Shape", "src/helper.ts#helper"],
        });
        assert.deepStrictEqual(shape(one).nodes, [
          ["src/helper.ts#helper", "symbol", "src/helper.ts", null],
          ["src/shape.ts#Shape", "symbol", "src/shape.ts", null],
        ]);
        assert.deepStrictEqual(shape(one).links, [["src/shape.ts#Shape", "src/helper.ts#helper"]]);

        const checked = yield* harness.index.checkNodes({
          projectId: PROJECT,
          cwd: harness.root,
          ids: ["src", "src/a.ts", "src/shape.ts#Shape.area", "src/shape.ts#Circle", "lib"],
        });
        assert.deepStrictEqual(checked.unknown, ["src/shape.ts#Circle", "lib"]);
      }),
    ),
);

/** A chain of importers: e → d → c → a → b. */
const CHAIN = {
  ...SOURCES,
  "src/d.ts": 'import { gamma } from "./c.ts";\nexport const delta = gamma;\n',
  "src/e.ts": 'import { delta } from "./d.ts";\nexport const epsilon = delta;\n',
};

it.effect("adds a node's neighbours in place, and drops an expansion only its nodes held", () =>
  withIndex({ files: CHAIN }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const ids = (graph: CodeLocalGraph) => graph.nodes.map((node) => [node.id, node.depth]);
      const plain = yield* harness.index.localGraph(graphInput(harness.root, "src/a.ts"));
      assert.deepStrictEqual(ids(plain), [
        ["src/a.ts", 0],
        ["src/b.ts", 1],
        ["src/c.ts", 1],
      ]);

      const both = yield* harness.index.localGraph(
        graphInput(harness.root, "src/a.ts", { expandedNeighbours: ["src/c.ts", "src/d.ts"] }),
      );
      assert.deepStrictEqual(ids(both), [
        ["src/a.ts", 0],
        ["src/b.ts", 1],
        ["src/c.ts", 1],
        ["src/d.ts", 2],
        ["src/e.ts", 3],
      ]);
      assert.deepStrictEqual(
        both.links.map((link) => [link.from, link.to]),
        [
          ["src/a.ts", "src/b.ts"],
          ["src/c.ts", "src/a.ts"],
          ["src/d.ts", "src/c.ts"],
          ["src/e.ts", "src/d.ts"],
        ],
      );

      // Without c's expansion, d is not shown, so its expansion adds nothing.
      const orphaned = yield* harness.index.localGraph(
        graphInput(harness.root, "src/a.ts", { expandedNeighbours: ["src/d.ts"] }),
      );
      assert.deepStrictEqual(ids(orphaned), ids(plain));

      // At the directory level, a folder's neighbours are its files' neighbours, rolled up.
      const folders = yield* harness.index.localGraph(
        graphInput(harness.root, "src/a.ts", {
          depth: 0,
          level: "directory",
          expandedNeighbours: ["src"],
        }),
      );
      assert.deepStrictEqual(ids(folders), [["src", 0]]);
    }),
  ),
);

it.effect("cleanup keeps what a branch, worktree or checkpoint reaches and removes the rest", () =>
  withIndex({ files: SOURCES }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      const worktree = yield* featureWorktree(harness);
      yield* write(worktree, { "src/c.ts": "export const gamma = 3;\n" });
      yield* harness.index.outline({ projectId: PROJECT, cwd: worktree, path: "src" });
      yield* git(harness.root, ["update-ref", "refs/t3/checkpoints/turn-1", "feature"]);

      const stored = yield* harness.index.storage;
      assert.strictEqual(stored.fileVersions, 6);
      assert.strictEqual(stored.unusedFileVersions, 0);

      // The worktree and branch go; the checkpoint still holds b.ts and d.ts, nothing holds c.ts.
      yield* git(harness.root, ["worktree", "remove", "--force", worktree]);
      yield* git(harness.root, ["branch", "-D", "--quiet", "feature"]);
      assert.strictEqual((yield* harness.index.storage).unusedFileVersions, 1);

      yield* git(harness.root, ["update-ref", "-d", "refs/t3/checkpoints/turn-1"]);
      assert.strictEqual((yield* harness.index.storage).unusedFileVersions, 3);
      const pruned = yield* harness.index.prune;
      assert.strictEqual(pruned.fileVersions, 3);
      const after = yield* harness.index.storage;
      assert.deepStrictEqual([after.fileVersions, after.unusedFileVersions], [3, 0]);

      // The repository's own checkout still answers.
      const outline = yield* harness.index.outline({
        projectId: PROJECT,
        cwd: harness.root,
        path: "src",
      });
      assert.strictEqual(outline.files.length, 3);
    }),
  ),
);

it.effect(
  "keeps the index when cleanup runs before a restarted server registers repositories",
  () =>
    withIndex({ files: SOURCES }, (harness) =>
      Effect.gen(function* () {
        yield* reach(harness.index, "ready");
        const registering = yield* Deferred.make<void>();
        const restarted = yield* harness.restart(registering);
        const pruned = yield* restarted.prune;
        assert.strictEqual(pruned.fileVersions, 0);

        yield* Deferred.succeed(registering, undefined);
        const ready = yield* reach(restarted, "ready");
        assert.strictEqual(ready?.files, 3);
        // Built from what was stored: nothing parsed again.
        assert.strictEqual(harness.jobs.filter((job) => job.op === "parse").length, 1);
      }),
    ),
);

it.effect("builds a repository again when cleanup deletes its index after it was turned on", () =>
  withIndex({ files: SOURCES }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "ready");
      yield* harness.setSettings({
        ...DEFAULT_SERVER_SETTINGS,
        projectSettingsOverrides: {
          [PROJECT]: { codeIndex: { enabled: false, skippedPaths: [] } },
        },
      });
      yield* reach(harness.index, "off");
      // Cleanup decides to drop the turned-off index; it is turned back on before the delete runs.
      const gate = yield* harness.holdNextDelete;
      const pruning = yield* Effect.forkChild(harness.index.prune);
      yield* gate.held;
      yield* harness.setSettings(DEFAULT_SERVER_SETTINGS);
      yield* reach(harness.index, "ready");
      yield* gate.release;
      assert.strictEqual((yield* Fiber.join(pruning)).fileVersions, 3);

      const rebuilt = yield* reach(harness.index, "ready");
      assert.strictEqual(rebuilt?.files, 3);
      assert.deepStrictEqual(parsedPaths(harness.jobs.at(-1)), [
        "src/a.ts",
        "src/b.ts",
        "src/c.ts",
      ]);
      const outline = yield* harness.index.outline({
        projectId: PROJECT,
        cwd: harness.root,
        path: "src",
      });
      assert.strictEqual(outline.files.length, 3);
    }),
  ),
);

it.effect("reports a turned-off repository as off and builds it when turned back on", () =>
  withIndex(
    {
      files: SOURCES,
      settings: {
        ...DEFAULT_SERVER_SETTINGS,
        projectSettingsOverrides: {
          [PROJECT]: { codeIndex: { enabled: false, skippedPaths: [] } },
        },
      },
    },
    (harness) =>
      Effect.gen(function* () {
        const off = yield* reach(harness.index, "off");
        assert.strictEqual(off?.files, 0);
        const refused = yield* harness.index
          .outline({ projectId: PROJECT, cwd: harness.root, path: "src" })
          .pipe(Effect.flip);
        assert.strictEqual(refused.reason, "off");
        const head = yield* git(harness.root, ["rev-parse", "HEAD"]);
        const unread = yield* harness.index.baseFacts({ root: harness.root, commit: head });
        assert.strictEqual(unread.state, "off");
        assert.strictEqual(harness.jobs.length, 0);

        yield* harness.setSettings({
          ...DEFAULT_SERVER_SETTINGS,
          projectSettingsOverrides: {
            [PROJECT]: { codeIndex: { enabled: true, skippedPaths: ["src/c.ts"] } },
          },
        });
        const ready = yield* reach(harness.index, "ready");
        assert.strictEqual(ready?.totalFiles, 2);
      }),
  ),
);

it.effect(
  "gives a base each code file's facts and typed links, at any commit of the repository",
  () =>
    withIndex(
      {
        files: {
          "packages/lib/package.json": '{ "name": "@x/lib", "exports": { ".": "./src/index.ts" } }',
          "packages/lib/src/index.ts":
            "export class Base {}\nexport interface Shape {}\nexport function make() {\n  return 1;\n}\n",
          "apps/web/src/a.ts": [
            'import { Base, make, type Shape } from "@x/lib";',
            'import { side } from "./side.ts";',
            "export class Widget extends Base implements Shape {",
            "  run() {",
            "    return make() + side;",
            "  }",
            "}",
            "",
          ].join("\n"),
          "apps/web/src/side.ts": "export const side = 1;\n",
          "apps/web/src/a.test.ts": 'import { Widget } from "./a.ts";\nnew Widget().run();\n',
        },
      },
      (harness) =>
        Effect.gen(function* () {
          yield* reach(harness.index, "ready");
          const head = yield* git(harness.root, ["rev-parse", "HEAD"]);
          const facts = yield* harness.index.baseFacts({ root: harness.root, commit: head });
          assert.strictEqual(facts.state, "ready");
          const files = facts.state === "ready" ? facts.files : new Map();
          assert.deepStrictEqual(files.get("apps/web/src/a.ts"), {
            properties: {
              language: "typescript",
              lines: 8,
              isTest: false,
              exports: ["Widget"],
              definitions: ["class Widget", "method Widget.run"],
              package: null,
            },
            links: [
              {
                target: "packages/lib/src/index.ts",
                types: ["imports", "calls", "extends", "implements"],
              },
              { target: "apps/web/src/side.ts", types: ["imports"] },
            ],
          });
          assert.strictEqual(files.get("packages/lib/src/index.ts")?.properties.package, "@x/lib");
          // A constructor isn't a call; the method call goes through a value, not the import.
          assert.deepStrictEqual(files.get("apps/web/src/a.test.ts")?.links, [
            { target: "apps/web/src/a.ts", types: ["imports"] },
          ]);
          assert.isTrue(files.get("apps/web/src/a.test.ts")?.properties.isTest);
          assert.isFalse(files.has("packages/lib/package.json"));

          // A pull request's commit answers for its own code, parsing only what it changed.
          yield* git(harness.root, ["switch", "--quiet", "-c", "feature"]);
          yield* write(harness.root, {
            "apps/web/src/side.ts": 'export { make as side } from "@x/lib";\n',
          });
          yield* git(harness.root, ["commit", "--quiet", "-am", "Side"]);
          const feature = yield* git(harness.root, ["rev-parse", "HEAD"]);
          yield* git(harness.root, ["switch", "--quiet", "main"]);
          const jobs = harness.jobs.length;
          // Readers asking at once share one build and one answer.
          const [onFeature, alsoOnFeature] = yield* Effect.all(
            [
              harness.index.baseFacts({ root: harness.root, commit: feature }),
              harness.index.baseFacts({ root: harness.root, commit: feature }),
            ],
            { concurrency: 2 },
          );
          assert.strictEqual(
            onFeature.state === "ready" ? onFeature.files : null,
            alsoOnFeature.state === "ready" ? alsoOnFeature.files : undefined,
          );
          assert.strictEqual(harness.jobs.length, jobs + 1);
          assert.deepStrictEqual(parsedPaths(harness.jobs[jobs]), ["apps/web/src/side.ts"]);
          assert.deepStrictEqual(
            onFeature.state === "ready" ? onFeature.files.get("apps/web/src/side.ts")?.links : null,
            [{ target: "packages/lib/src/index.ts", types: ["imports"] }],
          );
          const again = yield* harness.index.baseFacts({ root: harness.root, commit: head });
          assert.strictEqual(again.state === "ready" ? again.files : null, files);
          // A commit that changes only notes reads the same code.
          yield* write(harness.root, { "docs/Plan.md": "# Plan\n" });
          yield* git(harness.root, ["add", "."]);
          yield* git(harness.root, ["commit", "--quiet", "-m", "Plan"]);
          const notes = yield* git(harness.root, ["rev-parse", "HEAD"]);
          const onNotes = yield* harness.index.baseFacts({ root: harness.root, commit: notes });
          assert.strictEqual(onNotes.state === "ready" ? onNotes.files : null, files);
        }),
    ),
);

it.effect("waits while background work is paused, answering a file's own imports meanwhile", () =>
  withIndex({ files: SOURCES, run: false }, (harness) =>
    Effect.gen(function* () {
      yield* reach(harness.index, "waiting");
      const early = yield* harness.index.localGraph(
        graphInput(harness.root, "src/a.ts", { depth: 3 }),
      );
      assert.isTrue(early.usedByPending);
      assert.deepStrictEqual(
        early.nodes.map((node) => node.id),
        ["src/a.ts", "src/b.ts"],
      );
      assert.deepStrictEqual(parsedPaths(harness.jobs[0]), ["src/a.ts"]);
      const notYet = yield* harness.index
        .find({ projectId: PROJECT, cwd: harness.root, name: "beta" })
        .pipe(Effect.flip);
      assert.strictEqual(notYet.reason, "not-indexed");

      yield* harness.setPolicy(true);
      const ready = yield* reach(harness.index, "ready");
      assert.strictEqual(ready?.files, 3);
      // a.ts was already parsed for the question; the build parsed only the rest.
      assert.deepStrictEqual(parsedPaths(harness.jobs[1]), ["src/b.ts", "src/c.ts"]);
    }),
  ),
);
