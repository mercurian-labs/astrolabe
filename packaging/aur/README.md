# AUR packaging

## almagist-bin

`almagist-bin` packages Almagist's self-contained CLI archives
(`t3-<version>-linux-{x64,arm64}.tar.gz` from `mercurian-labs/almagist` releases) for x86_64 and
aarch64. The archive embeds Node, so the package needs no Node. It installs the archive in
`/opt/almagist`, a `/usr/bin/almagist` launcher and the `/usr/bin/gist` alias, and conflicts with
other packages that install `gist`. It does not package the desktop app.

Nothing publishes it yet: `.github/workflows/publish-aur.yml` is off. To update it for a release,
set `pkgver` (with `-` replaced by `_` for nightlies), reset `pkgrel`, and take both checksums from
the release's `SHA256SUMS`:

```bash
version=0.1.11
curl -fsSL "https://github.com/mercurian-labs/almagist/releases/download/v$version/SHA256SUMS" \
  | grep -E 'linux-(x64|arm64)\.tar\.gz$'
```

Then check it on Arch Linux:

```bash
cd packaging/aur/almagist-bin
namcap PKGBUILD
makepkg --printsrcinfo > .SRCINFO
makepkg --syncdeps --cleanbuild --clean --noconfirm
```

## t3code-bin and t3code-nightly-bin

Upstream's [`t3code-bin`](https://aur.archlinux.org/packages/t3code-bin) and
[`t3code-nightly-bin`](https://aur.archlinux.org/packages/t3code-nightly-bin) packages. Both
repackage T3 Code's official x86_64 and ARM64 AppImages from its GitHub Releases. They stay as
upstream keeps them, so syncs merge cleanly.

### Publishing

Upstream's release workflow calls `.github/workflows/publish-aur.yml` after publishing a GitHub
release; the workflow can also be run manually for a specific tag. It selects the stable or
nightly package, then updates its version and both architectures' asset names and checksums,
builds it for the host architecture, regenerates `.SRCINFO`, and pushes it to the AUR.

To validate a release on Arch Linux:

```bash
sudo pacman -Syu --needed base-devel github-cli jq namcap
GH_TOKEN=$(gh auth token) RELEASE_TAG=v0.1.7 \
  packaging/aur/scripts/release.sh
```
