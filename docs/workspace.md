# Workspace and token pipeline

The reusable package is `packages/terrazzo-react-native`. It builds an ESM Terrazzo
plugin with TypeScript declarations. `examples/expo` is a private workspace
consumer that imports the package's public API in its Terrazzo configuration.
Keeping the example in the workspace lets package and consumer changes be checked
together without publishing prereleases.

## Build ordering

The example declares `terrazzo-react-native` as a `workspace:*` development
dependency. Nx reads that edge from pnpm and uses this task order:

1. Build the plugin into its package-local `dist` directory.
2. Run `tz build` in the example, writing `src/generated/tokens.ts`.
3. Start Expo, check the example's types, or export its bundles.

Generated output is ignored by Git and reproduced by the task graph. Nx caches
plugin builds, token generation, type checks, tests, and example exports locally.
The lockfile and common TypeScript configuration participate in task inputs.
Development commands remain continuous and uncached. Package scripts can also be
run directly, but doing so bypasses Nx's prerequisite ordering.

## Conversion contract

The plugin uses Terrazzo's [plugin API](https://terrazzo.app/docs/reference/plugin-api/).
In `transform`, it applies the resolver's default input, converts each resolved
token, and registers a `react-native` transform. In `build`, it collects those
transforms and uses `outputFile` to emit `tokens.ts` beneath the configured output
directory. Terrazzo owns parsing, validation, alias resolution, and file writes.

The initial output is a named `tokens` export with original dot-delimited IDs as
quoted keys and `as const` for literal TypeScript types. IDs are serialized as
strings instead of being rewritten into JavaScript identifiers, avoiding naming
collisions. The output contains no imports or runtime dependencies.

| Token type                             | Initial conversion                                     |
| -------------------------------------- | ------------------------------------------------------ |
| `number`                               | JavaScript number                                      |
| `dimension` with `px`                  | JavaScript number in React Native logical layout units |
| `color` with numeric `srgb` components | Eight-digit hex string, including alpha                |
| Alias to a supported token             | Resolved by Terrazzo before conversion                 |

The px mapping is a design-unit convention, not physical device pixel scaling.
Components and alpha are quantized to 8-bit color channels. Rem dimensions,
non-sRGB colors, missing color components, and other token types fail with a token
ID in the error. This starter emits only the default resolver context; it doesn't
generate themes or alternate mode outputs. Composite types, additional color
conversion, relative units, and theming remain future integration work.

## Stack choices

The workspace uses Node, pnpm, Nx, TypeScript 6, ESLint, Prettier, Vitest, Knip,
and Changesets. React and React Native versions follow the official Expo SDK 58
blank TypeScript template. Expo handles the native and web bundle pipeline;
[its Metro setup supports pnpm monorepos](https://docs.expo.dev/guides/monorepos/).

The example's single screen needs no router, remote data, forms, API, or database.
Those preferred stack tools can be added when they serve a feature. Native styling
uses `StyleSheet.create`; there is no CSS pipeline or additional styling library.
