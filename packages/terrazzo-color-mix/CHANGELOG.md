# terrazzo-color-mix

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
