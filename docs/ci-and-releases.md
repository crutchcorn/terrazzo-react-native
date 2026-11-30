# CI and package releases

The workflows use the root `package.json` as the source of Node and pnpm versions.
Actions are pinned to commit SHAs. Checkout credentials are not persisted, and
permissions are scoped to individual jobs. PR checks run with read-only access;
the release workflow runs only on this repository's `main` branch.

## Verification

`ci.yml` runs on pull requests and pushes to `main`. Its independent jobs use the
same root commands as local development:

| Check       | Command             |
| ----------- | ------------------- |
| Format      | `pnpm format:check` |
| Lint        | `pnpm lint`         |
| Types       | `pnpm typecheck`    |
| Tests       | `pnpm test`         |
| Unused code | `pnpm knip`         |
| Build       | `pnpm build`        |

The matrix keeps running other checks when one fails. Nx builds workspace
dependencies before tests, so the native plugin's tests can import the color-mix
package on a fresh checkout. Types and builds also generate the Expo token file.

Changesets validates release metadata in the release actions.
`pnpm changeset:status` is a local command for inspecting pending releases, rather
than a required PR check: Changesets can reject an already-versioned release
branch whose package changes no longer have pending changeset files.

`zizmor.yml` runs separately on the same events. It uses annotations with
`advanced-security: false`, preserving finding-based failures rather than relying
on a SARIF upload. Strict collection also fails on malformed workflows. Run the
local equivalent with `zizmor --offline --strict-collection .github/workflows`;
GitHub's action additionally performs its online audits. Superseded CI and Zizmor
runs are canceled; release runs are serialized without canceling publication.

Protect `main` with these verification checks and `Run zizmor` before merging.
Branch protection is an account-side setting, not changed by these files.

## Changesets release flow

`release.yml` follows the separate Changesets v3 actions used by the
[reference release workflow](https://github.com/crutchcorn/layered-react-structure/blob/main/.github/workflows/release.yml):

1. `select-mode` installs tooling without lifecycle scripts and decides whether
   changesets need versioning, packages need publication, or there is no work.
2. `version` creates or updates a version PR. `pnpm version-packages` updates
   versions and changelogs, then refreshes the pnpm lockfile without lifecycle
   scripts. This job has GitHub write access but no OIDC permission.
3. After the version PR is merged, `pack` runs the full `pnpm check` with Nx cache
   reads disabled, then packs the publish plan into an artifact. This job has
   read-only access and no publishing identity.
4. `publish` installs release tooling without lifecycle scripts and publishes the
   checked tarballs from that artifact. It has OIDC permission for npm and content
   write permission for Git tags and GitHub releases. It does not rebuild packages.

The private root and example workspaces are excluded from npm publication. Only the two
public packages participate. No npm token, registry-auth configuration, or custom
publisher script is needed. The Changesets v3 CLI detects this pnpm workspace and
uses `pnpm publish` for its tarballs; pnpm 12 supports trusted publishing. The
selected Node 26.13.0 also bundles npm 11.20.0, satisfying npm's documented Node
22.14.0/npm 11.5.1 minimum if the npm publisher is used.

## Account setup before publication

npm package ownership, trusted-publisher bindings, and GitHub repository settings
are configured outside the workflow files. Verify the complete account-side setup
before activating publication:

- Confirm ownership and initial registration of `terrazzo-react-native` and
  `terrazzo-color-mix`. If a package needs an initial publish before its Settings
  page is available, complete that bootstrap using your npm account first.
- For **each** package, configure a GitHub Actions trusted publisher with user
  `crutchcorn`, repository `terrazzo-react-native`, and workflow filename
  `release.yml`. No GitHub environment is configured in this workflow, so leave
  that binding empty. Permit direct `npm publish`, rather than stage-only access.
- In GitHub's Actions settings, enable **Allow GitHub Actions to create and
  approve pull requests**. The Changesets version action uses the automatic
  GitHub token. CI on its generated PR may require a maintainer to select
  **Approve workflows to run**, as described by GitHub's workflow-trigger rules.
- Verify the complete runner, runtime, publisher, package ownership, and trust
  configuration together on the first intended release. npm can expire newly
  created trust bindings that are not used promptly; configure them when ready
  to release, following the current npm guidance.

Do not publish a package just to test these workflow files. `workflow_dispatch`
can retry release processing on `main` once account setup and an intended release
are ready; it uses the same verification and packing path.

Primary references: [Changesets automation](https://changesets.dev/guide/automating),
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/),
[pnpm publishing](https://pnpm.io/cli/publish), and
[GitHub workflow triggers](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow).
