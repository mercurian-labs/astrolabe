// @effect-diagnostics-next-line nodeBuiltinImport:off -- A one-shot CLI that writes three files.
import * as NodeFS from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- A one-shot CLI that writes three files.
import * as NodePath from "node:path";

import { almagistFingerprint } from "./baseline.ts";
import { buildContractManifest } from "./contractManifest.ts";
import { buildGoldenFrames } from "./goldenFrames.ts";
import { buildReplayOracle } from "./replayOracle.ts";

/**
 * Writes the native-client contract artifacts: `vp run almagist:export <out-dir>`. With
 * `--baseline`, writes only `almagistBaseline.json`, the fingerprint the tests hold later exports
 * to; refresh it after adding entries, never to accept a changed one.
 */
const baseline = process.argv[2] === "--baseline";
const outDir = baseline ? import.meta.dirname : process.argv[2];
if (outDir === undefined) {
  process.stderr.write("usage: node src/rpc/almagist/export.ts <out-dir> | --baseline\n");
  process.exit(1);
}

const manifest = buildContractManifest();
const frames = buildGoldenFrames();
const oracle = buildReplayOracle();
const artifacts = baseline
  ? { "almagistBaseline.json": almagistFingerprint(manifest, frames, oracle) }
  : {
      "almagist-contract-v1.json": manifest,
      "almagist-golden-frames.json": { formatVersion: 1, frames },
      "almagist-replay-oracle.json": oracle,
    };

NodeFS.mkdirSync(outDir, { recursive: true });
for (const [name, content] of Object.entries(artifacts)) {
  const file = NodePath.join(outDir, name);
  NodeFS.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
  process.stdout.write(`${file} ${NodeFS.statSync(file).size} bytes\n`);
}
