# terrazzo-color-mix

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
