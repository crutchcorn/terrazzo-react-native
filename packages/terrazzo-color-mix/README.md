# terrazzo-color-mix

Define computed colors with a structured recipe in
`$extensions["terrazzo-color-mix"]` on ordinary `$type: "color"` tokens. This package
owns the extension schema, TypeScript types, and a Terrazzo plugin that evaluates
mixes and publishes colors for participating output plugins.

Every token keeps a valid color or color alias in `$value` as its fallback. The
extension uses the [DTCG extension mechanism](https://www.designtokens.org/tr/2025.10/format/#extensions);
the recipe itself is specific to this package. It works with unmodified Terrazzo
and the ordinary `tz build` command.

Register the producer alongside an output plugin:

```ts
import { defineConfig } from '@terrazzo/cli';
import { RECOMMENDED_CONFIG } from '@terrazzo/parser';
import colorMix from 'terrazzo-color-mix';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.json'],
  plugins: [colorMix(), reactNative()],
  lint: {
    rules: {
      ...RECOMMENDED_CONFIG,
      'color-mix/valid-recipe': 'error',
      'color-mix/valid-color': 'error',
    },
  },
});
```

The plugin uses `enforce: 'pre'` to publish colors before ordinary output plugins
run. Registration is explicit; merely having a package installed doesn't activate
it. The plugin has no dependency on React Native and doesn't write output files.

## CSS output

Use the official `@terrazzo/plugin-css` with this package's CSS transform hook:

```ts
import { defineConfig } from '@terrazzo/cli';
import css from '@terrazzo/plugin-css';
import colorMix from 'terrazzo-color-mix';
import colorMixCSS from 'terrazzo-color-mix/css';

export default defineConfig({
  tokens: ['./tokens.json'],
  plugins: [colorMix(), css({ transform: colorMixCSS })],
  lint: {
    rules: {
      'core/valid-color': 'error',
      'color-mix/valid-recipe': 'error',
      'color-mix/valid-color': 'error',
    },
  },
});
```

The adapter evaluates each recipe and passes its computed color to Terrazzo's
CSS serializer. Ordinary aliases retain CSS `var(...)` references. Borders,
shadows, and gradients reference those computed variables, including through
alias chains. CSS plugin options such as variable names, selectors, `legacyHex`,
include/exclude filters, and wide-gamut fallbacks keep their normal behavior.

`colorMixCSS` returns `undefined` for tokens without a color recipe, allowing the
CSS plugin to use its normal transforms. If you already have a custom transform,
call `colorMixCSS(token, options)` and handle the remaining tokens when its result
is `undefined`. The adapter can evaluate recipes on its own; register `colorMix()`
for this package's lint rules and shared transforms used by other output plugins.
The CSS plugin is not imported by this package at runtime.

With the CSS plugin's `permutations` option, the adapter evaluates each
resolver context with that context's tokens, so a recipe over a themed input
computes a different color in each permutation's selector. Alternate legacy
modes (`$extensions.mode`) are rejected: the CSS plugin gives every legacy mode
the default token set, so a recipe would compute its default color everywhere.
Use resolver contexts, or `liveColorMixCSS`, instead. Use the
[runnable CSS example](../../examples/css/README.md) to generate a stylesheet.
The [resolver guide](../../docs/resolvers.md) shows how to share themed token
files between React Native and CSS, including complete context configuration.

### Live CSS output

`colorMixCSS` writes each recipe's result, so the color is fixed when the
stylesheet is built. When a page overrides an input at runtime (a theme, a
subtree's palette, or a value from data in an inline style), use
`liveColorMixCSS` instead. It writes each recipe as a CSS expression over the
custom properties it references, and the browser recomputes it wherever an input
changes:

```ts
import { liveColorMixCSS } from 'terrazzo-color-mix/css';

export default defineConfig({
  tokens: ['./tokens.json'],
  plugins: [colorMix(), css({ transform: liveColorMixCSS })],
});
```

| Recipe                                  | CSS                                                                |
| --------------------------------------- | ------------------------------------------------------------------ |
| An inline color with number references  | `oklch(var(--l) var(--c) var(--h))`                                |
| Two colors                              | `color-mix(in oklch, var(--a) 25%, var(--b) 75%)`                  |
| One color, alpha multiplied by 0–1      | `color-mix(in oklch, var(--a) calc(var(--o) * 100%), transparent)` |
| One inline OKLCH color with adjustments | `oklch(var(--l) calc(var(--c) * var(--ratio)) var(--h))`           |
| Any other adjustment                    | `oklch(from var(--a) calc(l * 0.8) c h / alpha)`                   |

References become the CSS plugin's own `var(...)` names, so `variableName` and
selectors apply as usual. Every referenced token, number tokens included, must
be in the stylesheet. Mix weights are written as percentages that total 100%,
because CSS fades a mix whose percentages total less. The expressions don't
depend on the token set, so they work in every resolver permutation and legacy
mode.

Differences from computed output:

- The browser gamut-maps the result, so a color outside the display's gamut can
  differ slightly from `colorMixCSS`'s build-time mapping, and there are no
  separate wide-gamut fallbacks. Before mapping, the values are the same.
- Adjustments other than a fade need
  [relative color syntax](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_colors/Relative_colors)
  (Chrome 119, Safari 18, Firefox 128). Inline OKLCH inputs and fades don't.
- CSS has no `raw` hue interpolation, and `okhsv` and `lab-d65` have no CSS color
  syntax; recipes using them fail with their token ID.

## Token format

```json
{
  "surface": {
    "$type": "color",
    "$value": { "colorSpace": "srgb", "components": [1, 1, 1] }
  },
  "brand": {
    "$type": "color",
    "$value": { "colorSpace": "oklch", "components": [0.43, 0.075, 160] }
  },
  "tint": {
    "$type": "color",
    "$value": "{surface}",
    "$extensions": {
      "terrazzo-color-mix": {
        "colorSpace": "oklch",
        "colors": [
          { "color": "{brand}", "weight": 0.15 },
          { "color": "{surface}", "weight": 0.85 }
        ]
      }
    }
  }
}
```

| Field        | Meaning                                                                    |
| ------------ | -------------------------------------------------------------------------- |
| `colorSpace` | Interpolation space; defaults to `oklch`. Accepts Terrazzo's color spaces. |
| `colors`     | One or two entries, each with `color` and optional `weight`.               |
| `color`      | A whole `{token.reference}` to a color or mix, or an inline color object.  |
|              | Inline `components` and `alpha` accept number-token references.            |
| `weight`     | Finite nonnegative number or number-token reference; defaults to 1.        |
| `hue`        | `shorter` (default), `longer`, `increasing`, `decreasing`, or `raw`.       |
| `adjust`     | Optional OKLCH channel adjustments after interpolation.                    |

Weights are relative: 1:1, 2:2, and 0.5:0.5 all produce the same mixture. Their
total must be positive. Large finite weights are scaled before normalization to
avoid overflow. Alpha uses premultiplied interpolation. Unlike
CSS percentage syntax, weights below a total of 1 don't add extra transparency;
use the input colors' alpha or an explicit alpha adjustment.

References can point forward, through ordinary aliases, or to other mix tokens.
Missing references, cycles, incompatible types, and invalid schemas fail with the
mix token's ID. Source tokens remain unchanged. No authored CSS strings or extra
preparation command are required.

## Colors built from scales

An inline color's `components` and `alpha` can reference number tokens, so a
palette can be generated from shared scales instead of repeating literal values.
Each reference must be a finite number token; alpha must resolve to 0–1.

```json
{
  "lightness": { "$type": "number", "40": { "$value": 0.47 } },
  "chroma": { "$type": "number", "40": { "$value": 0.098 } },
  "hue": { "$type": "number", "brand": { "$value": 250 } },
  "brand-40": {
    "$type": "color",
    "$value": { "colorSpace": "oklch", "components": [0.47, 0.098, 250] },
    "$extensions": {
      "terrazzo-color-mix": {
        "colors": [
          {
            "color": {
              "colorSpace": "oklch",
              "components": ["{lightness.40}", "{chroma.40}", "{hue.brand}"]
            }
          }
        ]
      }
    }
  }
}
```

Combine this with `adjust` for derived scales; for example, a muted ramp can add
`"adjust": { "chroma": { "multiply": "{chroma.ratio}" } }` to the same input.
Recipe lint rules check the resolved values.

## Fallbacks and references

With `colorMix()` and a participating output plugin, the recipe takes precedence
over `$value`, including when the fallback is an alias. Ordinary aliases to that
token use its computed color. Borders, shadows, and gradients can reference it
anywhere a color is expected.

Without the producer, or in an output plugin that does not consume its transforms,
`$value` remains the token's color. A fallback can be an approximation or an alias
to a suitable existing color; it does not need to duplicate the computed result.
Terrazzo validates the fallback even when the producer is registered, so it must
be present and valid. The producer does not rewrite source tokens or the values
seen by unrelated plugins.

Recipes belong on individual color tokens, including a group's `$root` token.
A group may supply the inherited `$type: "color"`; recipes on group metadata are
not inherited by its children. The producer evaluates every resolver context,
including recipes that a context overrides.

## OKLCH equations

Use one input color to derive a variation. Adjustments run in OKLCH, independently
of the interpolation space:

```json
{
  "$type": "color",
  "$value": "{brand}",
  "$extensions": {
    "terrazzo-color-mix": {
      "colors": [{ "color": "{brand}" }],
      "adjust": {
        "lightness": { "multiply": 0.8 },
        "chroma": { "multiply": 0.5 },
        "hue": { "add": 20 },
        "alpha": { "multiply": 0.5 }
      }
    }
  }
}
```

Each operation evaluates `channel * multiply + add`, defaulting to multiply 1 and
add 0. Operands can be finite numbers or number-token references. Setting
`multiply` to 0 and `add` to a number sets an absolute channel value. Missing
channels start at zero when adjusted; alpha is clamped to 0–1. Other channels
remain unclipped for the output plugin's gamut mapping.

Color.js supplies color-space conversion. A small interpolation helper preserves
unclipped coordinates because Color.js 0.7.1's convenience mixer gamut-maps its
inputs in bounded spaces. Tests cover wide-gamut inputs, hue arcs, alpha, missing
components, exact endpoints, and input immutability.

## Linting

Enable the rules directly in `lint.rules`. Keep Terrazzo's recommended token
checks by spreading its `RECOMMENDED_CONFIG` preset, then select the recipe rules
and options you need:

```ts
lint: {
  rules: {
    ...RECOMMENDED_CONFIG,
    'color-mix/valid-recipe': 'error',
    'color-mix/valid-color': 'error',
    'color-mix/max-gamut': ['error', { gamut: 'srgb' }],
    'color-mix/min-contrast': [
      'error',
      { pairs: [{ foreground: 'brand', background: 'tint' }] },
    ],
  },
}
```

Import `RECOMMENDED_CONFIG` from `@terrazzo/parser`, as in the configuration above.
Registering `colorMix()` makes these rules available; each rule must be enabled
explicitly. The four color policy rules reuse Terrazzo's implementations:

| Recipe rule              | Checks                                                                           | Delegates to                |
| ------------------------ | -------------------------------------------------------------------------------- | --------------------------- |
| `color-mix/valid-recipe` | Recipe shape, alpha, weights, operands, references, and cycles                   | Package schema and resolver |
| `color-mix/valid-color`  | Inline input color declarations, including channel ranges and unknown properties | `core/valid-color`          |
| `color-mix/colorspace`   | Inline declarations and the interpolation space (default `oklch`)                | `core/colorspace`           |
| `color-mix/max-gamut`    | Inline inputs and the computed result before output gamut mapping                | `core/max-gamut`            |
| `color-mix/min-contrast` | Configured pairs using computed colors and their aliases                         | `a11y/min-contrast`         |

Rules accept `error`, `warn`, or `off` and Terrazzo's `[severity, options]` syntax.
Options match the corresponding Terrazzo rule, including supported `ignore` globs,
which match the owning token's original ID. Recipe and core rules have independent
settings: configuring `core/max-gamut`, for example, does not enable
`color-mix/max-gamut`.

Use `color-mix/min-contrast` for pairs that should use computed colors. Configure
`a11y/min-contrast` separately only when you also want to check fallback values;
enabling both checks both versions of the palette. The plugin does not enable,
disable, or rewrite any rules. Normal color validation and other token rules,
such as naming and descriptions, remain controlled by your core rule settings.

Lint runs with `tz lint` and normal builds. Schema and reference errors are
reported before transformation, with token IDs and source locations. Disabling
or downgrading recipe lint does not make invalid recipes buildable: generation
still requires valid recipes. Lint rules check the default context; builds
evaluate every resolver context, so a recipe that is invalid only in another
context fails the build with its token ID. See
[how recipe linting works](../../docs/color-mix-linting.md).

## Types, schema, and plugin protocol

The package exports `ColorMixToken` (a color token with a required recipe),
`ColorMixValue` (the recipe), `ColorMixInput` (an inline input color), and
`ColorMixValueSchema` (its Valibot schema). `COLOR_MIX_EXTENSION` names the
extension key; `COLOR_MIX_FORMAT` names the output plugin protocol. The
`terrazzo-color-mix/css` subpath exports the CSS transform hooks, `colorMixCSS`
(default) and `liveColorMixCSS`, separately from the producer.

During the transform hook, the plugin publishes full-precision color values under
`format: 'terrazzo-color-mix'` for the default context (`input: {}`) and for each
permutation the resolver lists. Terrazzo doesn't list permutations for a resolver
too large to enumerate; the producer then publishes only the default context.
Each transform's ID matches its token;
its value is a serialized OKLCH color, including alpha. The protocol uses a CSS
color string for interchange between plugins; token authors use structured data.
Colors stay in their original gamut until the consumer converts them.

Consumers query `getTransforms({ format: COLOR_MIX_FORMAT, input })`, with `{}`
for the default context or a resolver input such as `{ theme: 'dark' }`, and parse
the result with Terrazzo's `parseColor`. They must use Terrazzo's alias provenance
when replacing colors in composite tokens. The React Native plugin implements
this adapter without a runtime import of this package. Alternate legacy modes are
not evaluated.
