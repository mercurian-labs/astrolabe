# Scoop

`almagist.json` is a template for a Scoop bucket (for example `mercurian-labs/scoop-bucket`).
Nothing in this repository publishes it yet, and it works only once releases ship Windows CLI
archives: today `release.yml` doesn't build them (see
[release destinations](../../docs/operations/release-destinations.md)).

It installs the self-contained CLI archive (`t3-<version>-win32-{x64,arm64}.zip`), which embeds
Node, and adds two shims: `almagist` and the `gist` alias. The `gist` shim shadows any other
`gist` command earlier on PATH.

## Updating for a release

In the bucket, Scoop fills the version, URLs and hashes from the release's `SHA256SUMS`:

```powershell
.\bin\checkver.ps1 -App almagist -Update
```

The first time, set `version` and the two `REPLACE_WITH_SHA256` values by hand from that file.
