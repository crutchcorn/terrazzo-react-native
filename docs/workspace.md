# Workspace and token pipeline

`packages/terrazzo-react-native` builds an ESM Terrazzo output plugin with
TypeScript declarations. `packages/terrazzo-color-mix` owns an independent color
extension, validation schema, and color producer. `examples/expo` is a private workspace
consumer that imports the package's public API in its Terrazzo configuration.
`examples/css` is a private CLI consumer that generates CSS custom properties
through the public CSS adapter and Terrazzo's official CSS plugin.
Keeping the example in the workspace lets package and consumer changes be checked
together without publishing prereleases.

## Build ordering

The example declares `terrazzo-react-native` as a `workspace:*` development
dependency. Nx reads that edge from pnpm and uses this task order:

1. Build the packages into their package-local `dist` directories.
2. Run `tz build` in the example, writing `src/generated/tokens.ts`.
3. Start Expo, check the example's types, or export its bundles.

Generated output is ignored by Git and reproduced by the task graph. Nx caches
plugin builds, token generation, type checks, tests, and example exports locally.
The lockfile and common TypeScript configuration participate in task inputs.
Development commands remain continuous and uncached. Package scripts can also be
run directly, but doing so bypasses Nx's prerequisite ordering.

## Conversion contract

The plugin uses Terrazzo's [plugin API](https://terrazzo.app/docs/reference/plugin-api/).
In `transform`, it reads normalized tokens for the default context and for each
configured context (`resolver.apply(input)`), converts each resolved token, and
registers a `react-native` transform for that input. In `build`, it collects those
transforms and uses `outputFile` to emit `tokens.ts` beneath the configured output
directory. Terrazzo owns parsing, validation, alias resolution, and file writes.

The initial output is a named `tokens` export with original dot-delimited IDs as
quoted keys and `as const` for literal TypeScript types. IDs are serialized as
strings instead of being rewritten into JavaScript identifiers, avoiding naming
collisions. The output contains no imports or runtime dependencies.

| Token type                 | Conversion                                                 |
| -------------------------- | ---------------------------------------------------------- |
| `number`                   | JavaScript number                                          |
| `dimension`                | px directly; rem multiplied by `rootFontSize` (default 16) |
| `color`                    | Eight-digit sRGB hex, including alpha                      |
| `fontFamily`               | First name in the stack                                    |
| `fontWeight`               | Terrazzo's normalized numeric weight                       |
| `strokeStyle`              | Native solid, dashed, or dotted border style               |
| `typography`               | Text style object                                          |
| `border`                   | Border style object                                        |
| `shadow`                   | Style object containing a `boxShadow` string               |
| `gradient`                 | Style object containing a `backgroundImage` string         |
| Alias to a supported token | Resolved by Terrazzo before conversion                     |

The px mapping is a design-unit convention, not physical device pixel scaling.
Rem values use an explicit build-time reference size; they don't track runtime
font preferences. Within typography, em letter spacing and dimension line heights
use that token's converted font size. Other em dimensions, including em font
sizes, are rejected because the required parent font size is unavailable.

The `contexts` option names resolver inputs to generate beside the default
tokens. The module then also exports `contexts`, where every context holds the
same keys: the tokens whose value differs from the default in any configured
context. A token defined in only some contexts is rejected, because Terrazzo
stores transforms only for tokens in the default context. Alternate legacy modes
are not emitted. Duration, cubic Bézier, transition, boolean, string,
and link tokens have no direct native style mapping and are rejected unless
`unsupported: 'skip'` leaves them out. `include` and `exclude` choose tokens by
ID for this output only, so a shared token source can carry web-only tokens
without Terrazzo's global `ignore.tokens`. Filtered tokens still take part in
alias resolution.

### Color conversion

The plugin directly depends on `@terrazzo/token-tools` for its `tokenToColor`
adapter and `colorjs.io` for conversion and serialization. Reusing Terrazzo's
adapter preserves its color-space IDs and channel conventions, including HSL,
OKLCH, Lab, and Display P3, rather than maintaining a second mapping table.
Color.js already participates in Terrazzo's dependency graph; a separate Culori
dependency would duplicate that capability.

All colors, including colors nested in borders, shadows, and gradient stops, are
converted to sRGB using Color.js's explicit `css` gamut mapping method. This
reduces out-of-gamut chroma rather than simply clipping channels. Components and
alpha are quantized to 8-bit hex values. Color.js handles missing components using
its color-space conversion semantics. Conversion runs during generation; the
generated module imports neither library. See [Color.js gamut mapping](https://colorjs.io/docs/gamut-mapping).

Structured mixes are owned by the separate
[`terrazzo-color-mix` package](../packages/terrazzo-color-mix/README.md). Its producer
publishes full-precision color transforms before the native consumer runs. The
native plugin queries that format without importing or detecting the optional
package. Terrazzo's original alias provenance identifies color references in
composites; the adapter replaces those values without mutating parser-owned data.
Recipes live in `$extensions["terrazzo-color-mix"]` on standard color tokens.
The producer evaluates a token's own recipe before following its `$value` alias,
which serves only as a fallback on that token. For ordinary aliases, it follows
the immediate `aliasChain` entry so recipes on intermediate tokens are not lost.
Recipe references and alias links share cycle detection and per-build caching.

The producer uses the hook's `tokens` for the default context and
`resolver.apply(input)` for other enumerated contexts. DTCG resolver files retain
extension metadata and alias provenance in those context sets. Terrazzo 2.11.0's
synthetic resolver for ordinary token files omits those fields, so the hook's
original tokens are needed for their default output. Neither plugin mutates the
parsed source. Participating consumers use computed transforms
for colors and composite color references; unrelated output plugins and builds
without the producer use the valid `$value` fallbacks. Core parsing and fallback
validation remain unchanged. No dependency patch or preprocessing step is used.
The extension mechanism is DTCG-compatible; the recipe schema is package specific.
See [using resolver contexts](resolvers.md) for downstream configuration and
theme consumption.

Enable `color-mix/*` rules directly in `lint.rules` for recipe validation and
color policies on inline inputs and computed results. Each rule has independent
severity and options; core settings are not copied or changed. Both lint and
transformation use the same recipe resolver. The lint adapter reuses rules from
the public plugin API without changing parsed tokens or core rules; see
[color-mix linting](color-mix-linting.md) for its settings and contrast behavior.

### CSS integration

The `terrazzo-color-mix/css` subpath exports a transform callback for the official
CSS plugin's `transform` option. It uses the existing recipe resolver on the
callback's original token set, substitutes a computed value on a copied color
token, and clears the fallback alias flags for that token. It then calls
`transformCSSValue` from `@terrazzo/token-tools/css`, preserving the official
serializer's color and gamut behavior. It imports no CSS plugin implementation.

The hook only overrides tokens with their own color recipe. Standard aliases use
Terrazzo's immediate alias-chain reference, and composite styles use CSS variables
to refer to the computed colors. That keeps variable naming, source descriptions,
include/exclude handling, and non-color transforms in the official CSS plugin.
The adapter returns `undefined` for other tokens so custom transforms can compose
with it. Both CSS generation and the producer remain free of source mutations.

CSS permutations pass each context's token set from `resolver.apply()`, which
keeps extension metadata in Terrazzo 2.11, including recipes a context overrides.
The adapter evaluates recipes with that set. Legacy alternate modes reuse the
default token set for every mode, so the adapter rejects them instead of writing
default-context colors under each mode's selector. `liveColorMixCSS` evaluates
nothing at build time and works with both.

`pnpm exec nx build css-example` builds the package and generates
`examples/css/dist/tokens.css`. The example declares its own CLI, parser, CSS
plugin, and workspace dependency. Nx builds it alongside the native example;
neither private example is published.

### Typography and borders

Typography's font family, size, weight, letter spacing, and line height map to
native text-style fields. A unitless line height is a multiplier and becomes
`fontSize * lineHeight`; dimension line heights become logical units directly.
Named font weights are normalized by Terrazzo before conversion. A font-family
stack selects its first name because native Text accepts one font name. The app
owns loading fonts and selecting platform-specific families.

Optional `fontStyle` accepts normal/italic. `textTransform` accepts native
none/capitalize/uppercase/lowercase values; `textDecoration` maps native
none/underline/line-through/underline line-through values to `textDecorationLine`.
`fontVariant` accepts normal or space-separated small-caps, numeric, and ligature
variants supported by native text styles, and emits an array. String
`fontVariationSettings` passes through for variable fonts. Other typography
properties fail explicitly instead of disappearing from the generated styles.

Borders emit `borderColor`, `borderWidth`, and `borderStyle`. Native borders
support solid, dashed, and dotted styles. Custom dash patterns and CSS styles
such as double, groove, or ridge are rejected. Border width and shadow blur must
be non-negative; negative shadow offsets and spread remain valid.

### Native API compatibility

Shadows use the modern [React Native `boxShadow` API](https://reactnative.dev/docs/view-style-props#boxshadow),
preserving multiple layers, offsets, blur, spread, inset, and alpha. The plugin
doesn't approximate CSS blur as legacy `shadowRadius` or invent an Android
elevation value. `boxShadow` requires the New Architecture; outset shadows require
Android 9+ and inset shadows require Android 10+.

Gradients emit `backgroundImage: 'linear-gradient(...)'` with explicit stop
positions and converted colors. DTCG gradient tokens do not specify direction;
`gradientAngle` supplies a global build-time direction, defaulting to 180 degrees
(top to bottom). These require native `backgroundImage` support. The Expo SDK 58 /
React Native 0.88 example supports the generated style properties; older React
Native versions must be checked before consuming these outputs. Neither mapping
requires an additional styling or gradient library.

## Stack choices

The workspace uses Node, pnpm, Nx, TypeScript 6, ESLint, Prettier, Vitest, Knip,
and Changesets. React and React Native versions follow the official Expo SDK 58
blank TypeScript template. Expo handles the native and web bundle pipeline;
[its Metro setup supports pnpm monorepos](https://docs.expo.dev/guides/monorepos/).

The example's single screen needs no router, remote data, forms, API, or database.
Those preferred stack tools can be added when they serve a feature. Native styling
uses `StyleSheet.create`; there is no CSS pipeline or additional styling library.
