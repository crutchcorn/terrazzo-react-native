# Contributing

## Setup

The root `package.json` is the authoritative toolchain declaration:
`engines.node` pins Node and `packageManager` pins pnpm. Install those versions
with your preferred version manager before installing dependencies. CI reads the
same fields. No environment variables, credentials, or native build tools are
required for token generation or the Expo Go example.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Scan the QR code in Expo Go on a device on the same network. The example targets
Expo SDK 58; use an Expo Go version that supports that SDK. `pnpm dev:web` opens the
same example in a browser.

## Workspace commands

| Command                 | Purpose                                                               |
| ----------------------- | --------------------------------------------------------------------- |
| `pnpm dev`              | Build the packages, generate tokens, and start Expo Go development    |
| `pnpm dev:web`          | Build the packages, generate tokens, and start the web preview        |
| `pnpm tokens`           | Build the packages and regenerate the example's token module          |
| `pnpm build`            | Build the packages and export the example for iOS, Android, and web   |
| `pnpm typecheck`        | Check the plugin and example, generating required inputs first        |
| `pnpm lint`             | Run shared ESLint checks                                              |
| `pnpm format`           | Format maintained files with Prettier                                 |
| `pnpm format:check`     | Check formatting                                                      |
| `pnpm test`             | Run the packages' Vitest integration and color-math tests             |
| `pnpm knip`             | Check unused files, exports, and dependencies                         |
| `pnpm check`            | Run formatting, linting, types, tests, unused-code checks, and builds |
| `pnpm changeset:status` | Inspect and validate pending package releases                         |

Run `pnpm exec nx build css-example` to generate the CSS example's stylesheet.
Its configuration uses the public `terrazzo-color-mix/css` export with the official
CSS plugin. The normal `pnpm check` includes its build and type checks.

Nx discovers projects from pnpm workspaces and their package scripts. Use
`pnpm exec nx show projects` to list projects and `pnpm exec nx graph` to inspect
dependencies. There is no Nx Cloud requirement.

## Editing tokens and the plugin

Edit `examples/expo/tokens.json` (dark-theme overrides live in
`tokens.dark.json`), then run `pnpm tokens`. Metro reloads when the
generated module changes. If you edit the plugin, the same command rebuilds it
before generating. The initial scaffold uses explicit regeneration; it doesn't
run a second watcher alongside Expo.

The generated `examples/expo/src/generated/tokens.ts` file and build outputs are
ignored by Git. Nx prepares them before development, type checking, and builds,
including on a fresh checkout. Consume the package's public export in the example
rather than importing its source by relative path.

`pnpm build` runs Metro exports; it does not compile an IPA or APK or launch a
device. Before changing token behavior, run the example in Expo Go and check the
affected styles on iOS and Android. For UI changes, also review mobile and larger
viewports, enlarged text/zoom, overflow, contrast, and any relevant keyboard or
screen-reader behavior.

## CI and versions

GitHub Actions reports separate Format, Lint, Types, Tests, Unused code, and Build
checks. Run `pnpm check` locally to run the same commands.
The separate Zizmor workflow produces annotations and fails on workflow findings
or collection errors. Run `zizmor --offline --strict-collection .github/workflows`
locally if Zizmor is installed. CI runs all projects while the workspace is small.

Use `pnpm changeset` for release-relevant package changes and
`pnpm changeset:status` to inspect the release plan. The release workflow opens a
version PR; merging it runs all checks, packs the public packages, and publishes
those tarballs using npm Trusted Publishing. `pnpm version-packages` updates
versions, changelogs, and the lockfile. The private examples are not published.
Check package contents locally with `pnpm --filter terrazzo-react-native pack`
and `pnpm --filter terrazzo-color-mix pack`.

Before the first release, verify npm ownership and trusted-publisher settings for
both packages, binding `crutchcorn/terrazzo-react-native` to `release.yml`. Enable
GitHub Actions version PR creation in repository settings. See
[CI and package releases](docs/ci-and-releases.md) for the job permissions,
account-side setup, and handling of generated version PR checks.

Color-mix recipes use normal color tokens and work with unmodified Terrazzo.
Keep tests running through the real parser and build hooks, covering computed
colors and `$value` fallbacks when the producer is absent. See the
[color pipeline](docs/workspace.md#color-conversion) for the shared plugin
protocol.
