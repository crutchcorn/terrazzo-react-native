# terrazzo-color-mix

## 0.3.0

### Minor Changes

- 81c8061: Inline recipe colors accept number-token references in `components` and `alpha`, so a palette can be built from shared lightness, chroma, and hue scales.
- 28e973e: Add `liveColorMixCSS` to `terrazzo-color-mix/css`. It writes each recipe as a CSS expression over the custom properties it references (`oklch()`, `color-mix()`, or relative color syntax), so the browser recomputes the color wherever a page overrides an input. `ColorMixInput` types an inline recipe color.
- 88e237f: Support resolver contexts. The color-mix producer publishes computed colors for every resolver permutation, and `colorMixCSS` evaluates recipes per context with the CSS plugin's `permutations` option (legacy alternate modes remain rejected). `reactNative({ contexts })` also exports a `contexts` object holding, for each named resolver input, the tokens whose values differ between contexts.

## 0.2.0

### Minor Changes

- 2d98fbb: Add `terrazzo-color-mix/css`, a transform hook for the official Terrazzo CSS
  plugin. Generate computed colors from structured recipes while preserving CSS
  variable aliases, composite references, custom naming, hex output, and gamut
  fallbacks. Include a runnable CSS token example and real CSS pipeline tests.

### Patch Changes

- 8dab5fc: License the packages under MIT and include the license text in published packages.

## 0.1.0

### Minor Changes

- 615be45: Add recipe linting through Terrazzo's plugin API with explicitly configured
  `color-mix/*` rules.
  Validate recipe structure and references before transformation, and reuse
  Terrazzo's color validity, colorspace, gamut, and contrast rules for recipe inputs
  and computed colors. Support independent rule severities, options, and ignore globs.
- b5ef1ab: Add a standalone color-mix extension package with weighted interpolation, OKLCH
  adjustments, references, schema, and types. Recipes live in
  `$extensions["terrazzo-color-mix"]` on ordinary color tokens with valid `$value`
  fallbacks. React Native consumes shared Terrazzo transforms in scalar colors and
  composite styles. No parser patch or preparation command is required.
