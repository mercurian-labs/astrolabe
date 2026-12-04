#!/usr/bin/env node

import * as NodeOS from "node:os";
import * as NodeURL from "node:url";

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

class DevLoupeError extends Schema.TaggedError<DevLoupeError>()("DevLoupeError", {
  message: Schema.String,
}) {}

interface CliOptions {
  readonly build: boolean;
  readonly homeDir: string;
  readonly vaultDir: string;
  readonly pairUrl: string | undefined;
  readonly extraArgs: ReadonlyArray<string>;
}

const parseArgs = (argv: ReadonlyArray<string>, path: Path.Path, repoRoot: string): CliOptions => {
  let build = false;
  let homeDir = path.join(NodeOS.tmpdir(), `almagist-loupe-dev-${process.pid}`);
  let vaultDir = repoRoot;
  let pairUrl: string | undefined;
  const extraArgs: Array<string> = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      extraArgs.push(...argv.slice(i + 1));
      break;
    }
    if (arg === "--build") {
      build = true;
    } else if (arg === "--home-dir" && argv[i + 1]) {
      homeDir = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === "--vault" && argv[i + 1]) {
      vaultDir = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === "--pair" && argv[i + 1]) {
      pairUrl = argv[i + 1]!;
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        `${[
          "Usage: vp run dev:loupe [options] [-- <almagist args>]",
          "",
          "Boots an isolated local apps/server and launches native/loupe apps/almagist against it.",
          "",
          "Options:",
          "  --build             Rebuild libloupe_native.a and apps/almagist/main.exe before launch",
          "  --home-dir <path>   Isolated server home directory (never ~/.almagist or ~/.t3)",
          "  --vault <path>      Vault folder passed to apps/almagist (default: repo root)",
          "  --pair <url>        Connect to an already-running server pairing URL (skips spawning server)",
        ].join("\n")}\n`,
      );
      process.exit(0);
    } else if (arg !== undefined) {
      extraArgs.push(arg);
    }
  }

  return { build, homeDir, vaultDir, pairUrl, extraArgs };
};

const runInherited = Effect.fn("devLoupe.runInherited")(function* (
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
    return yield* new DevLoupeError({
      message: `${command} ${args.join(" ")} exited with code ${exitCode}.`,
    });
  }
});

const startIsolatedServer = Effect.fn("devLoupe.startIsolatedServer")(function* (
  repoRoot: string,
  homeDir: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  yield* fs.makeDirectory(homeDir, { recursive: true });
  yield* Console.log(`[dev:loupe] Starting isolated apps/server (home=${homeDir})...`);

  const child = yield* spawner.spawn(
    ChildProcess.make("vp", ["run", "dev:server", "--home-dir", homeDir], {
      cwd: repoRoot,
    }),
  );

  const pairingDeferred = yield* Deferred.make<string, DevLoupeError>();
  const watchStream = (stream: typeof child.stdout) => {
    let buffer = "";
    return stream.pipe(
      Stream.decodeText(),
      Stream.runForEach((chunk) =>
        Effect.gen(function* () {
          process.stdout.write(chunk);
          buffer += chunk;
          const match = /pairingUrl:\s*(\S+)/.exec(buffer);
          if (match?.[1]) {
            yield* Deferred.succeed(pairingDeferred, match[1]);
          }
        }),
      ),
      Effect.ignore,
    );
  };

  yield* Effect.forkScoped(watchStream(child.stdout));
  yield* Effect.forkScoped(watchStream(child.stderr));
  yield* Effect.forkScoped(
    child.exitCode.pipe(
      Effect.flatMap((code) =>
        Deferred.fail(
          pairingDeferred,
          new DevLoupeError({
            message: `apps/server exited before emitting pairingUrl (code ${Number(code)}).`,
          }),
        ),
      ),
      Effect.ignore,
    ),
  );

  return yield* Deferred.await(pairingDeferred).pipe(
    Effect.timeoutOrElse({
      duration: Duration.seconds(120),
      orElse: () =>
        Effect.fail(
          new DevLoupeError({
            message: "Timed out after 120s waiting for pairingUrl from apps/server.",
          }),
        ),
    }),
  );
});

const program = Effect.scoped(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const scriptDir = path.dirname(NodeURL.fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(scriptDir, "..");
    const loupeDir = path.join(repoRoot, "native", "loupe");
    const nativeLib = path.join(loupeDir, "target", "release", "libloupe_native.a");
    const almagistBin = path.join(loupeDir, "_build", "default", "apps", "almagist", "main.exe");

    const options = parseArgs(process.argv.slice(2), path, repoRoot);

    for (const forbidden of [
      path.join(NodeOS.homedir(), ".almagist"),
      path.join(NodeOS.homedir(), ".t3"),
    ]) {
      if (options.homeDir === forbidden || options.homeDir.startsWith(`${forbidden}${path.sep}`)) {
        return yield* new DevLoupeError({
          message: `Refusing to run dev:loupe against live home directory: ${options.homeDir}`,
        });
      }
    }

    const hasSubmodule = yield* fs.exists(path.join(loupeDir, "dune-project"));
    if (!hasSubmodule) {
      return yield* new DevLoupeError({
        message:
          "native/loupe submodule is not initialized. Run: git submodule update --init native/loupe",
      });
    }

    if (options.build || !(yield* fs.exists(nativeLib))) {
      yield* Console.log("[dev:loupe] Building Rust host archive (libloupe_native.a)...");
      yield* runInherited(
        "cargo",
        ["build", "--release", "--manifest-path", "rust/loupe-native/Cargo.toml"],
        loupeDir,
      );
    }

    if (options.build || !(yield* fs.exists(almagistBin))) {
      yield* Console.log("[dev:loupe] Building OCaml native client (apps/almagist/main.exe)...");
      yield* runInherited("dune", ["build", "apps/almagist/main.exe"], loupeDir);
    }

    const pairingUrl = options.pairUrl ?? (yield* startIsolatedServer(repoRoot, options.homeDir));

    yield* Console.log(`[dev:loupe] Launching apps/almagist -> ${pairingUrl}`);
    yield* runInherited(
      almagistBin,
      ["--pair", pairingUrl, "--vault", options.vaultDir, ...options.extraArgs],
      loupeDir,
    );
  }),
).pipe(Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program);
