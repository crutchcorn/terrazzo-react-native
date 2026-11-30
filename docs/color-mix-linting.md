# Color-mix linting

Recipes are metadata on ordinary color tokens. Terrazzo's built-in rules inspect
token values, so they validate fallbacks but do not automatically traverse recipe
metadata. The producer registers namespaced rules through `Plugin.lint()`.
Consumers enable each `color-mix/*` rule explicitly in `lint.rules`. See the [package usage](../packages/terrazzo-color-mix/README.md#linting).

## Rule registration and configuration

Register `colorMix()` and configure `color-mix/valid-recipe` to validate recipe
structure and references. Enable `color-mix/valid-color`, `color-mix/colorspace`,
`color-mix/max-gamut`, and `color-mix/min-contrast` separately for the policies
needed by the project. Each uses its own severity and options. No settings are
copied from core rules, and no rules are enabled by installing the plugin.

The example spreads Terrazzo's exported `RECOMMENDED_CONFIG` into `lint.rules` to
retain its normal token checks, then declares the recipe policies directly. Core
rules still apply to original tokens and fallback values. This allows different
fallback and recipe policies without implicit changes to the configuration.

Choose `color-mix/min-contrast` for pairs that should use computed colors. The
original `a11y/min-contrast` evaluates fallbacks, so enabling both checks both
palettes and can reject a computed pair because its fallback differs. Neither
rule is automatically enabled or disabled.

Terrazzo's config hook is documented as read-only. The plugin uses it only to
read the registered plugins' public `lint()` rule objects. It does not replace
core rules, modify the parser, import private parser paths, or rewrite the final
config. Settings come directly from the caller's `lint.rules` object.

## Validation and projections

`color-mix/valid-recipe` runs the Valibot schema and the same color resolver used
by transformation. It catches non-color owners, malformed recipes, invalid alpha,
unresolved or incompatible references, nonfinite or negative weights, zero weight
totals, invalid numeric operands, and recipe/alias cycles. Structural diagnostics
include the token ID and recipe path. AST locations identify the recipe field;
semantic graph failures point at the recipe.

The remaining rules delegate to Terrazzo's registered implementations:

- Valid-color receives inline input declarations in temporary color-token shapes.
  Unknown inline properties are preserved so Terrazzo can diagnose them rather
  than losing them during schema parsing. The original recipe nodes provide
  source locations for channel and property diagnostics.
- Colorspace receives inline declarations and the computed color expressed in
  the recipe's declared interpolation space. This checks the authored choice,
  including its `oklch` default, rather than the resolver's internal OKLCH storage.
- Max-gamut receives inline inputs and the computed result before the native
  plugin's gamut mapping. It can reject an adjustment that moves valid inputs
  outside the allowed output gamut.
- Contrast receives a copy of the palette with computed colors substituted,
  including through ordinary aliases. Pair IDs, WCAG level, and large-text
  settings retain Terrazzo's semantics. Pairs involving invalid recipes are left
  to recipe validation; other pairs still run and retain their original numbers.

Referenced input declarations already pass through normal token rules. Input
projections retain their owner's real token ID so rule `ignore` globs work for
the whole recipe. Synthetic map keys distinguish inputs from results internally;
they are not exposed as new tokens or linted for naming and descriptions.

Parsed values, extension metadata, alias provenance, and source ASTs remain
unchanged. The adapters use copied token objects and AST wrappers. A fresh recipe
resolver supplies caching and cycle detection for each lint evaluation. Failed
recipes are left to the validation rule instead of producing cascading color
policy errors. Turning off lint does not bypass transformation's safety checks.

The lint rules evaluate the default context. Builds evaluate recipes in every
resolver context the producer publishes, so an invalid recipe in another context
still fails generation. Tests use real `parse()` and `lintRunner()` calls to
cover explicit rule severities and options, diagnostics, references, gamut, contrast,
and immutability. The Expo example runs the same rules through the normal CLI.

See Terrazzo's [lint configuration](https://terrazzo.app/docs/linting/) and
[plugin lint API](https://terrazzo.app/docs/reference/plugin-api/#lint).
