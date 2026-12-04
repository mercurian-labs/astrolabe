#!/usr/bin/env node

import * as NodeOS from "node:os";
import * as NodeURL from "node:url";

import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { BUILT_IN_THEMES } from "@t3tools/shared/themePalettes";
import * as Console from "effect/Console";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { chromium } from "playwright-core";

class LoupeReferencePackError extends Schema.TaggedError<LoupeReferencePackError>()(
  "LoupeReferencePackError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

const encodePrettyJson = Schema.encodeUnknownEffect(
  Schema.fromJsonString(Schema.Unknown, { space: 2 }),
);

interface CliOptions {
  readonly outDir: string;
  readonly capture: boolean;
  readonly pairUrl: string | undefined;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

const parseArgs = (argv: ReadonlyArray<string>, path: Path.Path): CliOptions => {
  let outDir = path.join(NodeOS.tmpdir(), "almagist-reference-pack");
  let capture = false;
  let pairUrl: string | undefined;
  let viewportWidth = 1440;
  let viewportHeight = 900;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === "--out" || arg === "-o") && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === "--capture") {
      capture = true;
    } else if (arg === "--tokens-only") {
      capture = false;
    } else if (arg === "--pair" && argv[i + 1]) {
      pairUrl = argv[i + 1]!;
      capture = true;
      i += 1;
    } else if (arg === "--width" && argv[i + 1]) {
      viewportWidth = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--height" && argv[i + 1]) {
      viewportHeight = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        `${[
          "Usage: vp run loupe:reference-pack [options]",
          "",
          "Generates machine-readable Almagist UI/UX reference artifacts for native parity agents:",
          "  - design-tokens.json   Exact Mercurian Light/Dark tokens (OKLCH + sRGB hex) & CSS variables",
          "  - feature-index.json   All verify-astrolabe feature walkthroughs and owned source files",
          "  - (with --capture)     Live apps/web 2x Retina PNGs & DOM computed geometry (Light & Dark)",
          "",
          "Options:",
          "  --out <dir>            Output directory (default: $TMPDIR/almagist-reference-pack)",
          "  --tokens-only          Emit design-tokens.json + feature-index.json only (default)",
          "  --capture              Also boot isolated apps/web + apps/server and capture PNGs + geometry",
          "  --pair <url>           Use an already-running dev server pairing URL with --capture",
          "  --width <px>           Capture viewport width (default: 1440)",
          "  --height <px>          Capture viewport height (default: 900)",
        ].join("\n")}\n`,
      );
      process.exit(0);
    }
  }

  return { outDir, capture, pairUrl, viewportWidth, viewportHeight };
};

function oklchToHex(input: string): string | null {
  const match = /^oklch\(\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)(?:\s*\/\s*([0-9.%]+))?\s*\)$/i.exec(
    input.trim(),
  );
  if (!match) return null;
  const L = Number(match[1]);
  const C = Number(match[2]);
  const H = (Number(match[3]) * Math.PI) / 180;
  const a = C * Math.cos(H);
  const b = C * Math.sin(H);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const linR = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const linG = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const linB = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const toByte = (v: number): string => {
    const clamped = Math.max(0, Math.min(1, v));
    const gamma = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return Math.round(gamma * 255)
      .toString(16)
      .padStart(2, "0");
  };

  return `#${toByte(linR)}${toByte(linG)}${toByte(linB)}`;
}

function buildPaletteMap(colors: Record<string, string>) {
  const out: Record<string, { readonly oklch: string; readonly hex: string | null }> = {};
  for (const [key, value] of Object.entries(colors)) {
    out[key] = { oklch: value, hex: oklchToHex(value) };
  }
  return out;
}

function extractCssVariables(css: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const match of css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+);/g)) {
    const name = match[1];
    const value = match[2]?.trim();
    if (name && value && !(name in vars)) {
      vars[name] = value;
    }
  }
  return vars;
}

function parseFeatureIndex(markdown: string) {
  const rows: Array<{
    readonly feature: string;
    readonly docPath: string;
    readonly owns: string;
  }> = [];
  for (const line of markdown.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cols = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cols.length < 3 || cols[0] === "Feature" || cols[0]?.startsWith("---")) continue;
    const fileMatch = /\(([^)]+\.md)\)/.exec(cols[1] ?? "");
    if (!fileMatch?.[1]) continue;
    rows.push({
      feature: cols[0] ?? "",
      docPath: `.agents/skills/verify-astrolabe/features/${fileMatch[1]}`,
      owns: cols[2] ?? "",
    });
  }
  return rows;
}

const tryPlaywright = <A>(label: string, thunk: () => Promise<A>) =>
  Effect.tryPromise({
    try: thunk,
    catch: (cause) =>
      new LoupeReferencePackError({
        message: `Playwright step failed: ${label}`,
        cause,
      }),
  });

const startIsolatedDev = Effect.fn("loupeReferencePack.startIsolatedDev")(function* (
  repoRoot: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const tempHome = yield* fs.makeTempDirectoryScoped({ prefix: "almagist-ref-home-" });
  yield* Console.log("[loupe:reference-pack] Starting isolated apps/web + apps/server...");

  const child = yield* spawner.spawn(
    ChildProcess.make("vp", ["run", "dev", "--home-dir", tempHome], {
      cwd: repoRoot,
    }),
  );

  const pairingDeferred = yield* Deferred.make<string, LoupeReferencePackError>();
  const watchStream = (stream: typeof child.stdout) => {
    let buffer = "";
    return stream.pipe(
      Stream.decodeText(),
      Stream.runForEach((chunk) =>
        Effect.gen(function* () {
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
          new LoupeReferencePackError({
            message: `vp run dev exited before pairingUrl (code ${Number(code)}).`,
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
          new LoupeReferencePackError({
            message: "Timed out after 120s waiting for pairingUrl from vp run dev.",
          }),
        ),
    }),
  );
});

const captureWebReference = Effect.fn("loupeReferencePack.captureWebReference")(function* (
  repoRoot: string,
  options: CliOptions,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const pairingUrl = options.pairUrl ?? (yield* startIsolatedDev(repoRoot));

  const browser = yield* Effect.acquireRelease(
    tryPlaywright("launch chromium", () => chromium.launch({ headless: true })),
    (instance) => Effect.promise(() => instance.close()).pipe(Effect.ignore),
  );

  const context = yield* tryPlaywright("create context", () =>
    browser.newContext({
      viewport: { width: options.viewportWidth, height: options.viewportHeight },
      deviceScaleFactor: 2,
    }),
  );
  const page = yield* tryPlaywright("open page", () => context.newPage());
  yield* tryPlaywright("navigate pairing URL", () =>
    page.goto(pairingUrl, { waitUntil: "networkidle", timeout: 45_000 }),
  );
  yield* Effect.sleep(Duration.millis(1500));

  for (const scheme of ["light", "dark"] as const) {
    yield* tryPlaywright(`emulate ${scheme}`, () => page.emulateMedia({ colorScheme: scheme }));
    yield* tryPlaywright(`apply ${scheme} class`, () =>
      page.evaluate((mode) => {
        document.documentElement.classList.toggle("dark", mode === "dark");
        document.documentElement.style.colorScheme = mode;
      }, scheme),
    );
    yield* Effect.sleep(Duration.millis(300));

    const pngPath = path.join(options.outDir, `web-workspace-${scheme}.png`);
    yield* tryPlaywright(`screenshot ${scheme}`, () => page.screenshot({ path: pngPath }));

    const geometry = yield* tryPlaywright(`sample geometry ${scheme}`, () =>
      page.evaluate(() => {
        const selectors = [
          "[data-sidebar-brand]",
          "[data-app-rail-toggle]",
          "[data-focused-place]",
          "aside",
          "header",
          "[role='tablist']",
          "[role='tab']",
          "textarea",
          "[contenteditable='true']",
        ];
        const samples: Record<
          string,
          {
            readonly rect: { x: number; y: number; width: number; height: number };
            readonly backgroundColor: string;
            readonly color: string;
            readonly borderRadius: string;
            readonly fontSize: string;
            readonly fontFamily: string;
            readonly cursor: string;
          }
        > = {};
        for (const selector of selectors) {
          const el = document.querySelector(selector);
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          samples[selector] = {
            rect: {
              x: Math.round(rect.x * 100) / 100,
              y: Math.round(rect.y * 100) / 100,
              width: Math.round(rect.width * 100) / 100,
              height: Math.round(rect.height * 100) / 100,
            },
            backgroundColor: cs.backgroundColor,
            color: cs.color,
            borderRadius: cs.borderRadius,
            fontSize: cs.fontSize,
            fontFamily: cs.fontFamily,
            cursor: cs.cursor,
          };
        }
        return {
          themeId: document.documentElement.dataset.themeId ?? null,
          samples,
        };
      }),
    );

    const geometryJson = yield* encodePrettyJson(geometry);
    yield* fs.writeFileString(
      path.join(options.outDir, `geometry-${scheme}.json`),
      `${geometryJson}\n`,
    );
    yield* Console.log(`[loupe:reference-pack] Captured ${pngPath}`);
  }
});

const program = Effect.scoped(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const scriptDir = path.dirname(NodeURL.fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(scriptDir, "..");
    const featuresReadme = path.join(
      repoRoot,
      ".agents",
      "skills",
      "verify-astrolabe",
      "features",
      "README.md",
    );
    const indexCss = path.join(repoRoot, "apps", "web", "src", "index.css");

    const options = parseArgs(process.argv.slice(2), path);
    yield* fs.makeDirectory(options.outDir, { recursive: true });

    const mercurian = BUILT_IN_THEMES.find((theme) => theme.id === "mercurian");
    if (!mercurian) {
      return yield* new LoupeReferencePackError({
        message: "Could not find built-in 'mercurian' theme in @t3tools/shared/themePalettes.",
      });
    }

    const lightColors = mercurian.colors as Record<string, string>;
    const darkColors = {
      ...lightColors,
      ...((mercurian.variants?.dark ?? {}) as Record<string, string>),
    };

    const cssSource = (yield* fs.exists(indexCss)) ? yield* fs.readFileString(indexCss) : "";
    const designTokens = {
      themeId: mercurian.id,
      label: mercurian.label,
      light: buildPaletteMap(lightColors),
      dark: buildPaletteMap(darkColors),
      cssVariables: extractCssVariables(cssSource),
    };

    const tokensPath = path.join(options.outDir, "design-tokens.json");
    yield* fs.writeFileString(tokensPath, `${yield* encodePrettyJson(designTokens)}\n`);

    const featureMarkdown = (yield* fs.exists(featuresReadme))
      ? yield* fs.readFileString(featuresReadme)
      : "";
    const featureIndex = parseFeatureIndex(featureMarkdown);
    const indexPath = path.join(options.outDir, "feature-index.json");
    yield* fs.writeFileString(indexPath, `${yield* encodePrettyJson(featureIndex)}\n`);

    yield* Console.log(
      `[loupe:reference-pack] Wrote ${tokensPath} (${Object.keys(lightColors).length} tokens) and ${indexPath} (${featureIndex.length} features).`,
    );

    if (options.capture) {
      yield* captureWebReference(repoRoot, options);
    }
  }),
).pipe(Effect.provide(NodeServices.layer));

NodeRuntime.runMain(program);
