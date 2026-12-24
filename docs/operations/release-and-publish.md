---
title: Release and publish
owner: Javier Plaza Sisqués
sources:
  - .github/workflows/**
  - release-please-config.json
  - .release-please-manifest.json
  - package.json
  - renovate.json
verified: e4e83a4
status: current
---

# Release and publish

Versioning and publishing are separate steps: release-please cuts the GitHub release and `publish.yml` ships its tag to npm (comment in `.github/workflows/publish.yml`).

```mermaid
sequenceDiagram
    autonumber
    actor M as Maintainer
    participant GH as GitHub (main)
    participant RP as release-please.yml
    participant PUB as publish.yml
    participant NPM as npm registry
    M->>GH: merge PR with Conventional Commits
    GH->>RP: push to main
    RP->>GH: open or update release PR (version, CHANGELOG.md)
    M->>GH: merge release PR
    GH->>RP: push to main
    RP->>GH: create tag and GitHub release
    GH->>PUB: release published
    PUB->>PUB: pnpm install --frozen-lockfile, pnpm check
    PUB->>NPM: npm view name@version
    alt version already published
        NPM-->>PUB: found
        PUB->>PUB: skip, exit 0
    else not published
        PUB->>NPM: npm publish --access public (OIDC)
    end
```

## Release

1. Every push to `main` runs `.github/workflows/release-please.yml` (`googleapis/release-please-action`). It keeps a release PR open with the next version and the `CHANGELOG.md` entry.
2. Configuration: `release-please-config.json` (`release-type: node`, `bump-minor-pre-major: true`, tags without component, e.g. `v0.1.0`) and `.release-please-manifest.json` (the last released version).
   While the version is `0.x`, a commit marked as breaking (`feat!:`, `fix!:` or a `BREAKING CHANGE:` footer) bumps the minor version instead of releasing `1.0.0` ([ADR-0010](../decisions/0010-the-kit-defines-how-to-work.md)).
3. The workflow uses the `RELEASE_PLEASE_TOKEN` secret instead of `GITHUB_TOKEN`, because a release created with `GITHUB_TOKEN` would not trigger `publish.yml`.
4. Merging the release PR creates the tag and the GitHub release.

### Announce a breaking change

A change is breaking when code that works with the last version on npm stops compiling or behaves differently. Mark its commit with `!` (`fix(domain)!: ...`). The pull requests are squashed, so the marker goes in the title of the pull request. release-please then lists the subject under "BREAKING CHANGES" in the release pull request and in `CHANGELOG.md`; a `BREAKING CHANGE:` footer replaces the subject with a longer text. Only the last footer of a commit counts.

If a merged commit lacks the marker, announce it from the description of a later pull request, with one block per change at the end:

```text
BEGIN_NESTED_COMMIT
chore(domain)!: rename the old name to the new one

BREAKING CHANGE: what breaks and what to do instead
END_NESTED_COMMIT
```

Before merging the release pull request, check that its list covers every change to the public API since the last version.

## Publish

1. A published release triggers `.github/workflows/publish.yml`; it can also be run by hand (`workflow_dispatch`) with a `tag` input such as `v0.1.0`.
2. It checks out that tag, sets up the exact version of Node.js that the workflow pins, and runs `pnpm install --frozen-lockfile` and `pnpm check`. It publishes with the npm that comes with that Node.js; trusted publishing needs npm >= 11.5.1.
3. If `name@version` from `package.json` is already on npm, it skips; otherwise it runs `npm publish --access public`. Authentication is OIDC (`id-token: write`); the npm trusted publisher must point to `publish.yml` by that exact file name.
4. `concurrency: publish` without cancellation: two publish runs never overlap.

## Update the dependencies and the workflow tools

Renovate opens the update pull requests on Mondays before 6am (`renovate.json`). Except for the lock file, it waits three days after each version comes out.

| Update | Who merges it |
|---|---|
| Minor and patch versions of the packages, and of pnpm | Renovate, when the checks pass |
| Refresh of the lock file | Renovate, when the checks pass |
| Major versions | A person |
| Anything in `.github/workflows/`: actions and Node.js, minor and patch versions included | A person |

With three update pull requests open, Renovate opens no more of those that wait for a person. The ones it merges itself have no such limit.

CI finds what breaks the tests, not malicious code that passes them. Before merging an update of an action, check what changed between the two commits.

Every action is pinned to a commit, with its full version in a comment (`# v7.0.1`), because the owner of an action can move a tag to other code. Renovate needs the comment to update the commit. Pin new actions the same way.

The `check` job of `ci.yml` uses the same version of Node.js as `publish.yml`, so the pull request finds a version that breaks the install, the tests or the build. Only a release runs `npm publish`. Change both together.

## Verify

- The `publish` workflow run is green and the version appears with `npm view @jsisques/ddd-kit version`.
- TBD (owner: Javier Plaza Sisqués): any smoke test of the published package (none exists in the repository).

## Roll back

Nothing in the repository automates a rollback.

- A failed `publish` run before `npm publish` leaves npm untouched: fix it and rerun with `workflow_dispatch` and the same tag. If the fault is in `publish.yml`, merge the fix into `main` and run the workflow from `main`: rerunning the failed run uses the old file. A rerun of an already published version skips safely.
- A broken published version: release a patch, then deprecate the broken version with a message that names the one to use. Applications that already installed it keep working.

  ```sh
  npm deprecate @jsisques/ddd-kit@<broken version> "Broken: use <fixed version>"
  ```

- Use `npm unpublish` only when the version must not stay available, such as one with a secret or malicious code. It can break the installs of whoever depends on it, npm restricts it after 72 hours, and the version number cannot be used again. Rotate a published secret too: whoever downloaded the version still has it.

## Open questions

- Should a smoke test install the packed tarball and import each subpath before publishing? (owner: Javier Plaza Sisqués)
