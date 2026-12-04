import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import Plist from "plist";

import {
  APP_BUNDLE_IDENTIFIER,
  APP_BUNDLE_NAME,
  assembleAppBundle,
  generateInfoPlist,
  generateLauncherScript,
  LOG_DIRECTORY,
} from "./build-loupe-app.ts";

const runsShell = HostProcess.Platform.defaultValue() !== "win32";

/** Stand-ins for the almagist CLI and the native client; each records what it was asked. */
const makeFixture = Effect.fn("test.makeFixture")(function* (options: {
  readonly runningServerUrl?: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "almagist-native-app-test-" });
  const home = path.join(root, "home");
  yield* fs.makeDirectory(home);
  const files = {
    calls: path.join(root, "server-calls"),
    terminated: path.join(root, "server-terminated"),
    clientArgs: path.join(root, "client-args"),
  };
  const pairBranch = options.runningServerUrl
    ? `printf 'Pairing URL: %s\\n' '${options.runningServerUrl}'; exit 0`
    : `echo "no running server" >&2; exit 1`;
  const serverCli = path.join(root, "almagist");
  yield* fs.writeFileString(
    serverCli,
    `#!/bin/sh
printf '%s\\n' "$*" >> '${files.calls}'
if [ "$1" = pair ]; then ${pairBranch}; fi
trap 'printf terminated > "${files.terminated}"; kill "$sleeper" 2>/dev/null; exit 0' TERM
printf 'Almagist server is ready.\\nToken: stub-token\\nPairing URL: http://127.0.0.1:4321/pair#token=stub-token\\nApp link: almagist://pair?token=stub-token\\n'
sleep 30 &
sleeper=$!
wait "$sleeper"
`,
  );
  yield* fs.chmod(serverCli, 0o755);
  const client = path.join(root, "client");
  yield* fs.writeFileString(
    client,
    `#!/bin/sh\nfor arg do printf '%s\\n' "$arg"; done > '${files.clientArgs}'\n`,
  );
  const bundle = yield* assembleAppBundle({
    outDir: path.join(root, "dist"),
    binaryPath: client,
    version: "1.2.3",
  });
  return { root, home, serverCli, bundle, files };
});

const runLauncher = Effect.fn("test.runLauncher")(function* (
  fixture: Effect.Success<ReturnType<typeof makeFixture>>,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const exitCode = yield* Effect.scoped(
    spawner
      .spawn(
        ChildProcess.make("sh", [fixture.bundle.launcherPath, ...args], {
          env: {
            HOME: fixture.home,
            PATH: yield* Config.String("PATH"),
            TMPDIR: fixture.root,
            ALMAGIST_SERVER_BIN: fixture.serverCli,
          },
        }),
      )
      .pipe(Effect.flatMap((child) => child.exitCode)),
  );
  return Number(exitCode);
});

const readLines = (file: string) =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(file)),
    Effect.map((text) => text.split("\n").filter((line) => line.length > 0)),
  );

it.layer(NodeServices.layer)("build-loupe-app", (it) => {
  it.effect("writes an Info.plist that names the launcher, identity and URL scheme", () =>
    Effect.sync(() => {
      const xml = generateInfoPlist({ version: "0.4.0", iconFile: "AppIcon" });
      assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<!DOCTYPE plist/u);
      assert.deepEqual(Plist.parse(xml), {
        CFBundleDevelopmentRegion: "en",
        CFBundleDisplayName: "Almagist Native",
        CFBundleExecutable: "almagist-launcher",
        CFBundleIdentifier: "dev.mercurian.almagist.native",
        CFBundleInfoDictionaryVersion: "6.0",
        CFBundleName: "Almagist Native",
        CFBundlePackageType: "APPL",
        CFBundleShortVersionString: "0.4.0",
        CFBundleVersion: "0.4.0",
        CFBundleIconFile: "AppIcon",
        CFBundleURLTypes: [
          { CFBundleURLName: "dev.mercurian.almagist.native", CFBundleURLSchemes: ["almagist"] },
        ],
        LSApplicationCategoryType: "public.app-category.developer-tools",
        LSMinimumSystemVersion: "14.0",
        NSHighResolutionCapable: true,
      });
      assert.notProperty(Plist.parse(generateInfoPlist({ version: "0.4.0" })), "CFBundleIconFile");
    }),
  );

  it.effect("writes a launcher that stops what it started on every way out", () =>
    Effect.sync(() => {
      const script = generateLauncherScript();
      assert.match(script, /^#!\/bin\/sh\n/u);
      for (const trap of [
        "trap cleanup EXIT",
        "trap 'exit 129' HUP",
        "trap 'exit 130' INT",
        "trap 'exit 143' TERM",
      ]) {
        assert.include(script, trap);
      }
      assert.include(script, 'kill -TERM "$SERVER_PID"');
      assert.include(script, 'kill -TERM "$CLIENT_PID"');
      assert.include(script, `LOG_DIR="$HOME/${LOG_DIRECTORY}"`);
    }),
  );

  it.effect("assembles the bundle with executable launcher and client", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const fixture = yield* makeFixture({});
      const icon = path.join(fixture.root, "brand.png");
      yield* fs.writeFileString(icon, "png");
      const { appDir } = yield* assembleAppBundle({
        outDir: path.join(fixture.root, "dist"),
        binaryPath: fixture.serverCli,
        version: "1.2.3",
        iconPath: icon,
      });
      assert.equal(appDir, path.join(fixture.root, "dist", APP_BUNDLE_NAME));
      const contents = path.join(appDir, "Contents");
      assert.deepEqual((yield* fs.readDirectory(contents)).toSorted(), [
        "Info.plist",
        "MacOS",
        "PkgInfo",
        "Resources",
      ]);
      assert.deepEqual((yield* fs.readDirectory(path.join(contents, "MacOS"))).toSorted(), [
        "almagist-bin",
        "almagist-launcher",
      ]);
      for (const executable of ["almagist-bin", "almagist-launcher"]) {
        const { mode } = yield* fs.stat(path.join(contents, "MacOS", executable));
        assert.equal(mode & 0o777, 0o755, executable);
      }
      assert.equal(
        yield* fs.readFileString(path.join(contents, "MacOS", "almagist-bin")),
        yield* fs.readFileString(fixture.serverCli),
      );
      assert.deepEqual(yield* fs.readDirectory(path.join(contents, "Resources")), ["AppIcon.png"]);
      const plist = Plist.parse(
        yield* fs.readFileString(path.join(contents, "Info.plist")),
      ) as Record<string, unknown>;
      assert.equal(plist.CFBundleIdentifier, APP_BUNDLE_IDENTIFIER);
      assert.equal(plist.CFBundleShortVersionString, "1.2.3");
      assert.notProperty(plist, "CFBundleIconFile", "a PNG is not a bundle icon");

      const missing = yield* assembleAppBundle({
        outDir: fixture.root,
        binaryPath: path.join(fixture.root, "no-such-binary"),
        version: "1.2.3",
      }).pipe(Effect.flip);
      assert.equal(missing._tag, "LoupeAppInputError");
    }).pipe(Effect.scoped),
  );

  it.effect.skipIf(!runsShell)(
    "starts an embedded server, pairs the client with it, and stops it when the client exits",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const fixture = yield* makeFixture({});
        const exitCode = yield* runLauncher(fixture, ["-psn_0_42", "--vault", "/vault"]);

        assert.equal(exitCode, 0);
        assert.deepEqual(yield* readLines(fixture.files.clientArgs), [
          "--pair",
          "http://127.0.0.1:4321/pair#token=stub-token",
          "--vault",
          "/vault",
        ]);
        const serverHome = path.join(
          fixture.home,
          "Library",
          "Application Support",
          "AlmagistNative",
          "server",
        );
        assert.deepEqual(yield* readLines(fixture.files.calls), [
          "pair --label Almagist Native",
          `serve --base-dir ${serverHome} --host 127.0.0.1`,
        ]);
        assert.equal(yield* fs.readFileString(fixture.files.terminated), "terminated");

        const logDir = path.join(fixture.home, LOG_DIRECTORY);
        const launcherLog = yield* fs.readFileString(path.join(logDir, "launcher.log"));
        assert.include(launcherLog, "starting embedded server");
        assert.include(launcherLog, "stopping embedded server");
        const serverLog = yield* fs.readFileString(path.join(logDir, "server.log"));
        assert.include(serverLog, "Almagist server is ready.");
        assert.notInclude(`${launcherLog}${serverLog}`, "stub-token");
        assert.deepEqual(
          (yield* fs.readDirectory(fixture.root)).filter((name) =>
            name.startsWith("almagist-native."),
          ),
          [],
          "the launcher removes its work directory",
        );
      }).pipe(Effect.scoped),
  );

  it.effect.skipIf(!runsShell)("pairs with a server that is already running", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const fixture = yield* makeFixture({
        runningServerUrl: "http://127.0.0.1:3773/pair#token=running",
      });
      assert.equal(yield* runLauncher(fixture, []), 0);
      assert.deepEqual(yield* readLines(fixture.files.clientArgs), [
        "--pair",
        "http://127.0.0.1:3773/pair#token=running",
      ]);
      assert.deepEqual(yield* readLines(fixture.files.calls), ["pair --label Almagist Native"]);
      assert.isFalse(yield* fs.exists(fixture.files.terminated));
    }).pipe(Effect.scoped),
  );
});
