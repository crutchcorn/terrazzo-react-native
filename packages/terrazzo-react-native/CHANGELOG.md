# terrazzo-react-native

## 0.2.0

### Minor Changes

- fb7e758: Add `include` and `exclude` token ID globs and `unsupported: 'skip'`, so a shared token source can carry tokens the native output doesn't need (such as durations and easings) without removing them from other plugins' output.
- 88e237f: Support resolver contexts. The color-mix producer publishes computed colors for every resolver permutation, and `colorMixCSS` evaluates recipes per context with the CSS plugin's `permutations` option (legacy alternate modes remain rejected). `reactNative({ contexts })` also exports a `contexts` object holding, for each named resolver input, the tokens whose values differ between contexts.

## 0.1.1

### Patch Changes

- 8dab5fc: License the packages under MIT and include the license text in published packages.

## 0.1.0

### Minor Changes

- 9abe36c: Add the initial Terrazzo plugin for generating a typed tokens export containing
  numbers, native dimensions from px values, and sRGB colors for StyleSheet.create.
- 2f2ff6d: Generate native typography, border, shadow, gradient, font, and stroke tokens.
  Convert Terrazzo's supported color spaces, including OKLCH and Display P3, to
  gamut-mapped sRGB hex at build time. Add configurable rem sizing and gradient
  direction, with explicit errors for values that lack native style equivalents.
- b5ef1ab: Add a standalone color-mix extension package with weighted interpolation, OKLCH
  adjustments, references, schema, and types. Recipes live in
  `$extensions["terrazzo-color-mix"]` on ordinary color tokens with valid `$value`
  fallbacks. React Native consumes shared Terrazzo transforms in scalar colors and
  composite styles. No parser patch or preparation command is required.

### Patch Changes

- 36cf248: Add repository, homepage, and issue links with the package's monorepo directory.
