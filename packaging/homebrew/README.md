# Homebrew

Templates for a Homebrew tap (for example `mercurian-labs/homebrew-tap`). Nothing in this
repository publishes them yet; copy them into the tap for each release.

- `Formula/almagist.rb` installs the self-contained CLI archive
  (`t3-<version>-{darwin-arm64,linux-x64,linux-arm64}.tar.gz`) into `libexec`, and links
  `almagist` and the `gist` alias. The archive embeds Node, so the formula has no dependencies.
  There is no Intel Mac archive (Node single executables don't support it); Intel Macs use the cask.
  It declares `conflicts_with "gist"`, because homebrew-core's `gist` formula installs the same
  command.
- `Casks/almagist.rb` installs the desktop app from `Almagist-<version>-{arm64,x64}.dmg`. The app
  updates itself, so the cask sets `auto_updates true`. The desktop app offers its own `almagist`
  command in **Settings → About**.

## Updating for a release

Set `version` in both files, then fill each `REPLACE_WITH_SHA256`:

```sh
version=0.1.11
base="https://github.com/mercurian-labs/almagist/releases/download/v$version"
# Formula: the CLI archives are listed in the release's SHA256SUMS.
curl -fsSL "$base/SHA256SUMS" | grep -E 't3-.*-(darwin-arm64|linux-(x64|arm64))\.tar\.gz$'
# Cask: the disk images are not in SHA256SUMS, so hash the downloads.
for arch in arm64 x64; do curl -fsSL "$base/Almagist-$version-$arch.dmg" | shasum -a 256; done
```

Check them in the tap with `brew audit --strict --online almagist` and
`brew install --build-from-source ./Formula/almagist.rb && brew test almagist`.
