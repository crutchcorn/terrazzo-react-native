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

| Command             | Purpose                                                               |
| ------------------- | --------------------------------------------------------------------- |
| `pnpm dev`          | Build the packages, generate tokens, and start Expo Go development    |
| `pnpm dev:web`      | Build the packages, generate tokens, and start the web preview        |
| `pnpm tokens`       | Build the packages and regenerate the example's token module          |
| `pnpm build`        | Build the packages and export the example for iOS, Android, and web   |
| `pnpm typecheck`    | Check the plugin and example, generating required inputs first        |
| `pnpm lint`         | Run shared ESLint checks                                              |
| `pnpm format`       | Format maintained files with Prettier                                 |
| `pnpm format:check` | Check formatting                                                      |
| `pnpm test`         | Run the packages' Vitest integration and color-math tests             |
| `pnpm knip`         | Check unused files, exports, and dependencies                         |
| `pnpm check`        | Run formatting, linting, types, tests, unused-code checks, and builds |

Nx discovers projects from pnpm workspaces and their package scripts. Use
`pnpm exec nx show projects` to list projects and `pnpm exec nx graph` to inspect
dependencies. There is no Nx Cloud requirement.

## Editing tokens and the plugin

Edit `examples/expo/tokens.json`, then run `pnpm tokens`. Metro reloads when the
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

GitHub Actions runs `pnpm check` and uses Zizmor to lint workflows with failures
enabled. You can run `zizmor --offline .github/workflows` locally if Zizmor is
installed. CI runs all projects while this workspace is small; affected checks can
be introduced once a reliable base commit exists.

Use `pnpm changeset` for release-relevant package changes and
`pnpm version-packages` to apply planned versions. The private Expo example is not
published. Check package contents with `pnpm --filter terrazzo-react-native pack`.
There is no publish workflow yet. Before adding one, configure and verify npm
Trusted Publishing with GitHub OIDC, runner and npm CLI compatibility, package
ownership, and repository/workflow trust bindings.

pnpm automatically applies the [parser compatibility patch](patches/README.md).
Read that ledger before upgrading Terrazzo. `terrazzo-color-mix` needs this
registration capability for custom mix tokens used in standard color fields.
The patch must be applied by any downstream consumer until equivalent support is
available upstream; don't publish packages assuming it travels with them.
