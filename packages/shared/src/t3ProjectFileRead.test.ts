import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { preferredProjectFileRead, readT3ProjectFileText } from "./t3ProjectFile.ts";

it.layer(NodeServices.layer)("readT3ProjectFileText", (it) => {
  const withFiles = Effect.fn("withFiles")(function* (files: Record<string, string>) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "almagist-project-file-" });
    for (const [name, contents] of Object.entries(files)) {
      yield* fileSystem.writeFileString(path.join(root, name), contents);
    }
    return { root, path };
  });

  it.effect("reads almagist.json when a project has both", () =>
    Effect.gen(function* () {
      const { root, path } = yield* withFiles({ "almagist.json": "almagist", "t3.json": "t3" });
      const read = Option.getOrThrow(yield* readT3ProjectFileText(root));
      assert.deepStrictEqual(read, {
        filePath: path.join(root, "almagist.json"),
        contents: "almagist",
      });
    }),
  );

  it.effect("falls back to t3.json when almagist.json is missing", () =>
    Effect.gen(function* () {
      const { root, path } = yield* withFiles({ "t3.json": "t3" });
      const read = Option.getOrThrow(yield* readT3ProjectFileText(root));
      assert.deepStrictEqual(read, { filePath: path.join(root, "t3.json"), contents: "t3" });
    }),
  );

  it.effect("is none when the project has neither", () =>
    Effect.gen(function* () {
      const { root } = yield* withFiles({});
      assert.isTrue(Option.isNone(yield* readT3ProjectFileText(root)));
    }),
  );
});

describe("preferredProjectFileRead", () => {
  const almagist = { contents: "almagist", exists: true };
  const t3 = { contents: "t3", exists: true };
  const missing = { contents: "", exists: false };

  it("prefers almagist.json, then t3.json, and waits while almagist.json loads", () => {
    assert.strictEqual(preferredProjectFileRead(almagist, t3), almagist);
    assert.strictEqual(preferredProjectFileRead(almagist, undefined), almagist);
    assert.strictEqual(preferredProjectFileRead(missing, t3), t3);
    assert.strictEqual(preferredProjectFileRead(null, t3), t3);
    assert.isUndefined(preferredProjectFileRead(missing, undefined));
    assert.isUndefined(preferredProjectFileRead(undefined, t3));
  });
});
