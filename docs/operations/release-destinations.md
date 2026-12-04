# Almagist release destinations

> For maintainers. Where an Almagist release ships today, what is off and why, and the one-time
> steps before the first run. The workflow mechanics are upstream's, in [03_release.md](./03_release.md);
> where the two disagree, this page describes Almagist.

Last reviewed: 2026-10-25, against `astrolabe/launch`.

Releases are GitHub Releases on `mercurian-labs/almagist`, cut by `.github/workflows/release.yml`
on a `vX.Y.Z` tag push or a manual dispatch. There is no nightly schedule.

| Destination                                     | Status   | Notes                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS desktop, arm64 and x64 (`.dmg`, `.zip`)   | Ships    | Signed and notarized with the five Apple secrets. `APPLE_TEAM_ID` and `MACOS_PROVISIONING_PROFILE` are both set, so the build embeds that profile: it must be a Developer ID profile for `com.mercurian.almagist` on team `SC9Q89Q4B6`.                                                                                                                                                         |
| Linux desktop, x64 and arm64 (AppImage, `.deb`) | Ships    | Unsigned, as upstream.                                                                                                                                                                                                                                                                                                                                                                          |
| CLI archives and `SHA256SUMS`                   | Ships    | `t3-<version>-{darwin-arm64,linux-x64,linux-arm64}.tar.gz`. No Intel Mac archive (Node SEA). Install scripts, `almagist update` and SSH installs read them.                                                                                                                                                                                                                                     |
| npm `almagist`                                  | Ships    | Launcher only; downloads the archive above. Installs `almagist` and the `gist` alias. Trusted publishing with `--provenance` from `publish_cli`. Needs the npm step below.                                                                                                                                                                                                                      |
| Desktop auto-update                             | Ships    | electron-builder's feed is this repository (`GITHUB_REPOSITORY`). Stable and nightly carry manifests; preview never does.                                                                                                                                                                                                                                                                       |
| Windows desktop and CLI                         | Off      | Not launching yet. `release.yml` does not call the Windows jobs; `release-desktop.yml` keeps them. The npm launcher and `install.ps1` still list Windows and fail with "not listed in SHA256SUMS".                                                                                                                                                                                              |
| Remote access and sign-in (relay, auth)         | Off      | No `RELAY_DOMAIN` or `AUTH_URL` variable, so clients build with both hidden. Setting `RELAY_DOMAIN=relay.almagist.app` and `AUTH_URL=https://web.almagist.app` (and `CLOUDFLARE_ACCOUNT_ID` as a variable for the relay's tracing state) turns them on. The cloud API answers on `cloud.almagist.app` behind the `web.almagist.app` router ([infra/cloud](../../infra/cloud/README.md)).        |
| Hosted web app (`web.almagist.app`)             | Ships    | Upstream's channel router on Cloudflare: `almagist-app` (`apps/web/cloudflare/router.ts`) serves `almagist-app-latest` or `almagist-app-nightly` (`apps/web/wrangler.jsonc`) by the cookie Settings → Update track sets. `deploy_web` deploys the release's channel after npm, then the router; previews deploy neither. Skips without the Cloudflare secrets. Needs the Cloudflare step below. |
| AUR                                             | Off      | `publish-aur.yml` is `if: false`. `packaging/aur/almagist-bin` packages the Linux CLI archives; publishing needs an AUR account, `AUR_SSH_PRIVATE_KEY`, a release script for it and the `publish_aur` job back in `release.yml`.                                                                                                                                                                |
| iOS and Android stores (EAS)                    | Manual   | `mobile-eas-production.yml` runs only from a dispatch, never on push. Points at `@mercurian/almagist` (`apps/mobile/app.config.ts`) and App Store Connect app `6841769262` (`apps/mobile/eas.json`).                                                                                                                                                                                            |
| Website                                         | Separate | `almagist.app` is `apps/landing`, the Cloudflare Worker `almagist-site` (`apps/landing/wrangler.jsonc`), deployed by `deploy-landing.yml` on pushes to `main` that touch it, or a dispatch. Its download page reads this repository's latest release.                                                                                                                                           |
| Homebrew, Scoop                                 | Manual   | Templates in `packaging/homebrew` (formula `almagist`, cask `almagist`) and `packaging/scoop`; see their READMEs. Nothing publishes them yet.                                                                                                                                                                                                                                                   |
| Discord, winget                                 | None     | No Almagist channel or package. `release.yml` has no Discord job.                                                                                                                                                                                                                                                                                                                               |

## Before the first release

1. Rename the GitHub repository to `mercurian-labs/almagist` (**Settings → General → Repository
   name**). GitHub redirects the old repository's URLs, but every value in the code
   names the new one.
2. Delete the old prereleases on the repository (`v0.0.29-nightly.*`, `v0.0.41-preview.*`) and
   their tags. They are titled "T3 Code", and stable dispatches, generated notes and the nightly
   updater all start from the newest nightly they find.
3. Make the repository public: **Settings → General → Danger Zone → Change visibility**. The
   install scripts, the launcher and the landing page fetch release assets anonymously.
4. Enable the workflow: **Actions → Release → Enable workflow** (it is disabled by hand).
5. Register the npm trusted publisher: on npmjs.com, **almagist → Settings → Trusted
   publishing → GitHub Actions**, with organization `mercurian-labs`, repository `almagist`,
   workflow filename `release.yml` and no environment (`publish_cli` uses none). npm offers the
   form only for a package that exists, so if `almagist` has never been published, publish the
   launcher tarball once by hand first.
6. Let the Cloudflare token deploy both sites: the `CLOUDFLARE_API_TOKEN` secret needs **Account →
   Workers Scripts: Edit**, and for the `almagist.app` zone **Workers Routes: Edit**, **DNS: Edit**
   and **Zone: Read** (custom domains write their own DNS records). Both workflows read
   `CLOUDFLARE_ACCOUNT_ID` as a secret. The first deploys create the custom domains `almagist.app`,
   `web.almagist.app`, `latest.web.almagist.app`, `nightly.web.almagist.app` and the `nightly.almagist.app` and `stable.almagist.app` shortcuts; if one fails on a conflicting record, delete it under **DNS → Records** and
   rerun. For `www.almagist.app`, add a proxied `AAAA` record to `100::` and a **Rules → Redirect
   Rules** entry (the "Redirect from WWW to root" template, 301, keep the query string).

## Cutting a release

- **Preview** (exercises the whole pipeline, reaches no user): **Actions → Release → Run workflow**,
  any branch, channel `preview`; or
  `gh workflow run release.yml -R mercurian-labs/almagist --ref main -f channel=preview`. It
  publishes a prerelease and npm's `preview` dist-tag. Check that the `.dmg` opens on a clean Mac
  without a Gatekeeper warning and that `npx almagist@preview --version` runs.
- **Stable**: push a `vX.Y.Z` tag on `main`. A stable dispatch instead builds the newest nightly's
  commit, so it needs a nightly dispatched first. After publishing, `finalize` pushes the version
  bump to `main` with the release GitHub App (`RELEASE_APP_ID`), which must be installed on the
  repository and allowed to push there.
- Every channel runs the release quality checks and the full test suites first; a red suite blocks
  the release.
