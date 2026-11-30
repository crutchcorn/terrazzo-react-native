# Color-mix linting

Recipes are metadata on ordinary color tokens. Terrazzo's built-in rules inspect
token values, so they validate fallbacks but do not automatically traverse recipe
metadata. The producer registers namespaced rules through `Plugin.lint()`.
`colorMixLintRules()` enables validation and maps existing color-policy settings
to those rules. See the [package usage](../packages/terrazzo-color-mix/README.md#linting).

## Rule registration and configuration

The helper starts with Terrazzo's exported `RECOMMENDED_CONFIG`, enables
`color-mix/valid-recipe` as an error, and overlays the caller's settings. It copies
the configured severity and options for `core/valid-color`, `core/colorspace`,
`core/max-gamut`, and `a11y/min-contrast` to their `color-mix/*` counterparts unless
the caller explicitly supplies a recipe rule. Unrelated rule settings survive.
It creates a new settings object rather than changing the caller's config.

Contrast is routed exclusively to the recipe-aware rule. Running the original
contrast rule as well would evaluate fallbacks and could reject a palette whose
computed colors meet the requirement. Fallback shape validation, gamut policies,
and other token rules continue to run normally. Consumers wanting different
fallback and recipe policies can configure the namespaced rules directly.

Terrazzo's config hook is documented as read-only. The plugin uses it only to
read the registered plugins' public `lint()` rule objects. It does not replace
core rules, modify the parser, import private parser paths, or rewrite the final
config. The helper supplies the settings explicitly before `defineConfig()`.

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

The lint rules currently evaluate only the default context, matching the two
plugins' output contract. Tests use real `parse()` and `lintRunner()` calls to
cover severity and option forwarding, diagnostics, references, gamut, contrast,
and immutability. The Expo example runs the same rules through the normal CLI.

See Terrazzo's [lint configuration](https://terrazzo.app/docs/linting/) and
[plugin lint API](https://terrazzo.app/docs/reference/plugin-api/#lint).
