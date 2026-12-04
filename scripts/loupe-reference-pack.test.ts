import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { BUILT_IN_THEMES } from "@t3tools/shared/themePalettes";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const PaletteEntry = Schema.Struct({ oklch: Schema.String, hex: Schema.NullOr(Schema.String) });
const DesignTokens = Schema.Struct({
  themeId: Schema.String,
  label: Schema.String,
  light: Schema.Record(Schema.String, PaletteEntry),
  dark: Schema.Record(Schema.String, PaletteEntry),
  cssVariables: Schema.Record(Schema.String, Schema.String),
});
const FeatureIndex = Schema.Array(
  Schema.Struct({ feature: Schema.String, docPath: Schema.String, owns: Schema.String }),
);
const readJson = <S extends Schema.Top>(schema: S, file: string) =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(file)),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

it.layer(NodeServices.layer)("loupe reference pack", (it) => {
  it.effect("writes every Mercurian token as hex and indexes every feature walkthrough", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const script = yield* path.fromFileUrl(new URL("./loupe-reference-pack.ts", import.meta.url));
      const repoRoot = path.dirname(path.dirname(script));
      const outDir = path.join(
        yield* fs.makeTempDirectoryScoped({ prefix: "loupe-reference-pack-" }),
        "pack",
      );

      const node = yield* HostProcess.ExecutablePath;
      const stdout = yield* spawner.string(
        ChildProcess.make(node, [script, "--tokens-only", "--out", outDir], { cwd: repoRoot }),
      );
      assert.match(stdout, /\(62 tokens\).*\(13 features\)/u);
      assert.deepEqual((yield* fs.readDirectory(outDir)).toSorted(), [
        "design-tokens.json",
        "feature-index.json",
      ]);

      const tokens = yield* readJson(DesignTokens, path.join(outDir, "design-tokens.json"));
      const mercurian = BUILT_IN_THEMES.find((theme) => theme.id === "mercurian");
      assert.ok(mercurian);
      const light: Record<string, string> = mercurian.colors;
      const dark: Record<string, string> = { ...light, ...mercurian.variants?.dark };
      assert.equal(tokens.themeId, "mercurian");
      for (const [mode, source] of [
        ["light", light],
        ["dark", dark],
      ] as const) {
        const written = tokens[mode];
        assert.lengthOf(Object.keys(written), 62, `${mode} tokens`);
        assert.deepEqual(Object.keys(written).toSorted(), Object.keys(source).toSorted());
        for (const [name, entry] of Object.entries(written)) {
          assert.equal(entry.oklch, source[name], `${mode} ${name} keeps the theme's OKLCH`);
          assert.match(entry.hex ?? "", /^#[0-9a-f]{6}$/u, `${mode} ${name} converts to sRGB`);
        }
      }
      assert.deepEqual([tokens.light.canvas?.hex, tokens.dark.canvas?.hex], ["#f7f7f7", "#0e1415"]);
      assert.deepEqual(
        [tokens.light.focusBar?.hex, tokens.dark.focusBar?.hex],
        ["#a0492a", "#d4774f"],
      );
      assert.isNotEmpty(Object.keys(tokens.cssVariables));

      const features = yield* readJson(FeatureIndex, path.join(outDir, "feature-index.json"));
      const featuresDir = path.join(repoRoot, ".agents/skills/verify-astrolabe/features");
      const walkthroughs = (yield* fs.readDirectory(featuresDir))
        .filter((file) => file.endsWith(".md") && file !== "README.md")
        .map((file) => `.agents/skills/verify-astrolabe/features/${file}`);
      assert.deepEqual(
        features.map((feature) => feature.docPath).toSorted(),
        walkthroughs.toSorted(),
      );
      for (const feature of features) {
        assert.isNotEmpty(feature.feature);
        assert.isNotEmpty(feature.owns, `${feature.feature} names the code it owns`);
      }
    }),
  );
});
