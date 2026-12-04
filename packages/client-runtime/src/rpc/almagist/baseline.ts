import type { buildContractManifest } from "./contractManifest.ts";
import type { GoldenFrame } from "./goldenFrames.ts";
import type { ReplayOracle } from "./replayOracle.ts";

/** cyrb53: a 53-bit string hash, enough to notice that a published entry changed. */
function hash(value: unknown): string {
  const text = JSON.stringify(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const each = (entries: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(entries).map(([key, value]) => [key, hash(value)]));

/**
 * One hash per published entry of the three artifacts. A native client builds against these, so
 * a later export may add entries but must keep every fingerprinted one byte-identical.
 */
export function almagistFingerprint(
  manifest: ReturnType<typeof buildContractManifest>,
  frames: ReadonlyArray<GoldenFrame>,
  oracle: ReplayOracle,
) {
  return {
    protocol: hash(manifest.protocol),
    dispatchCommands: hash(manifest.dispatchCommands),
    groups: each(manifest.groups),
    methods: each(manifest.rpc.methods),
    roots: each(manifest.rpc.roots),
    defs: each(manifest.rpc.$defs),
    httpPaths: each(manifest.http.paths),
    signedUrlPaths: each(manifest.http.signedUrlPaths),
    mediaTicketPaths: each(manifest.http.mediaTicketPaths),
    httpComponents: each(manifest.http.components.schemas),
    frames: Object.fromEntries(frames.map((frame) => [frame.name, hash(frame)])),
    scenarios: Object.fromEntries(
      oracle.scenarios.map((scenario) => [scenario.id, hash(scenario)]),
    ),
  };
}
