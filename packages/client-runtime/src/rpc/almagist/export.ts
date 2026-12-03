// @effect-diagnostics-next-line nodeBuiltinImport:off -- A one-shot CLI that writes three files.
import * as NodeFS from "node:fs";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- A one-shot CLI that writes three files.
import * as NodePath from "node:path";

import { buildContractManifest } from "./contractManifest.ts";
import { buildGoldenFrames } from "./goldenFrames.ts";
import { buildReplayOracle } from "./replayOracle.ts";

/** Writes the native-client contract artifacts: `vp run almagist:export <out-dir>`. */
const outDir = process.argv[2];
if (outDir === undefined) {
  process.stderr.write("usage: node src/rpc/almagist/export.ts <out-dir>\n");
  process.exit(1);
}

const artifacts = {
  "almagist-contract-v1.json": buildContractManifest(),
  "almagist-golden-frames.json": { formatVersion: 1, frames: buildGoldenFrames() },
  "almagist-replay-oracle.json": buildReplayOracle(),
};

NodeFS.mkdirSync(outDir, { recursive: true });
for (const [name, content] of Object.entries(artifacts)) {
  const file = NodePath.join(outDir, name);
  NodeFS.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`);
  process.stdout.write(`${file} ${NodeFS.statSync(file).size} bytes\n`);
}
