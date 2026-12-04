#!/usr/bin/env node

import * as NodeURL from "node:url";

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

class LoupeSyncContractsError extends Schema.TaggedError<LoupeSyncContractsError>()(
  "LoupeSyncContractsError",
  {
    message: Schema.String,
  },
) {}

const runInherited = Effect.fn("loupeSyncContracts.runInherited")(function* (
  command: string,
  args: ReadonlyArray<string>,
  cwd: string,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const exitCode = yield* Effect.scoped(
    Effect.gen(function* () {
      const child = yield* spawner.spawn(
        ChildProcess.make(command, [...args], {
          cwd,
          stdin: "inherit",
          stdout: "inherit",
          stderr: "inherit",
        }),
      );
      return yield* child.exitCode.pipe(Effect.map(Number));
    }),
  );
  if (exitCode !== 0) {
    return yield* new LoupeSyncContractsError({
      message: `${command} ${args.join(" ")} exited with code ${exitCode}.`,
    });
  }
});

const program = Effect.scoped(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const scriptDir = path.dirname(NodeURL.fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(scriptDir, "..");
    const loupeDir = path.join(repoRoot, "native", "loupe");
    const contractDir = path.join(loupeDir, "schema", "astrolabe");
    const codegenScript = path.join(loupeDir, "schema", "astrolabe_codegen.py");

    const args = new Set(process.argv.slice(2));
    const checkOnly = args.has("--check");
    const writeCodegen = args.has("--write");

    if (!(yield* fs.exists(codegenScript))) {
      return yield* new LoupeSyncContractsError({
        message:
          "native/loupe submodule is not initialized. Run: git submodule update --init native/loupe",
      });
    }

    if (checkOnly) {
      const tmpDir = yield* fs.makeTempDirectoryScoped({ prefix: "almagist-contract-check-" });
      yield* runInherited(
        "vp",
        ["run", "--filter", "@t3tools/client-runtime", "almagist:export", tmpDir],
        repoRoot,
      );
      for (const file of [
        "almagist-contract-v1.json",
        "almagist-golden-frames.json",
        "almagist-replay-oracle.json",
      ]) {
        const fresh = yield* fs.readFileString(path.join(tmpDir, file));
        const pinned = yield* fs.readFileString(path.join(contractDir, file));
        if (fresh !== pinned) {
          return yield* new LoupeSyncContractsError({
            message: `Contract drift detected in native/loupe/schema/astrolabe/${file}. Run: vp run loupe:sync-contracts --write`,
          });
        }
      }
      yield* runInherited("python3", [codegenScript, "--check"], loupeDir);
      yield* Console.log("[loupe:sync-contracts] Contracts and generated OCaml codecs match.");
      return;
    }

    yield* runInherited(
      "vp",
      ["run", "--filter", "@t3tools/client-runtime", "almagist:export", contractDir],
      repoRoot,
    );
    yield* runInherited("python3", [codegenScript, writeCodegen ? "--write" : "--check"], loupeDir);
  }),
).pipe(Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program);
