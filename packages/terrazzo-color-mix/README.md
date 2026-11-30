# terrazzo-color-mix

Define computed colors with a structured recipe in
`$extensions["terrazzo-color-mix"]` on ordinary `$type: "color"` tokens. This package
owns the extension schema, TypeScript types, and a Terrazzo plugin that evaluates
mixes and publishes colors for participating output plugins.

Every token keeps a valid color or color alias in `$value` as its fallback. The
extension uses the [DTCG extension mechanism](https://www.designtokens.org/tr/2025.10/format/#extensions);
the recipe itself is specific to this package. It works with unmodified Terrazzo
and the ordinary `tz build` command. This package is unpublished.

Register the producer alongside an output plugin:

```ts
import { defineConfig } from '@terrazzo/cli';
import colorMix, { colorMixLintRules } from 'terrazzo-color-mix';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.json'],
  plugins: [colorMix(), reactNative()],
  lint: { rules: colorMixLintRules() },
});
```

The plugin uses `enforce: 'pre'` to publish colors before ordinary output plugins
run. Registration is explicit; merely having a package installed doesn't activate
it. The plugin has no dependency on React Native and doesn't write output files.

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
not inherited by its children. Both plugins currently emit only the default
context.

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

Use `colorMixLintRules()` for recipe validation and Terrazzo's recommended rules.
Pass your existing rule settings to apply color policies to recipes as well:

```ts
lint: {
  rules: colorMixLintRules({
    'core/max-gamut': ['error', { gamut: 'srgb' }],
    'a11y/min-contrast': [
      'error',
      { pairs: [{ foreground: 'brand', background: 'tint' }] },
    ],
  }),
}
```

The plugin registers these rules through Terrazzo's normal lint API:

| Recipe rule              | Checks                                                                           | Inherits settings from           |
| ------------------------ | -------------------------------------------------------------------------------- | -------------------------------- |
| `color-mix/valid-recipe` | Recipe shape, alpha, weights, operands, references, and cycles                   | Enabled as `error` by the helper |
| `color-mix/valid-color`  | Inline input color declarations, including channel ranges and unknown properties | `core/valid-color`               |
| `color-mix/colorspace`   | Inline declarations and the interpolation space (default `oklch`)                | `core/colorspace`                |
| `color-mix/max-gamut`    | Inline inputs and the computed result before output gamut mapping                | `core/max-gamut`                 |
| `color-mix/min-contrast` | Configured pairs using computed colors and their aliases                         | `a11y/min-contrast`              |

The four color policy rules reuse Terrazzo's own implementations. The helper
copies their severities and options, including supported `ignore` globs, to the
recipe rules. Globs match the owning token's original ID. Explicit `color-mix/*`
settings override inherited ones. Rules can use `error`, `warn`, or `off` and
Terrazzo's `[severity, options]` syntax. Without the helper, opt into these rules
explicitly in `lint.rules`.

Fallback color validation stays enabled. The helper routes contrast exclusively
to `color-mix/min-contrast` and disables the fallback-only `a11y/min-contrast`
check, so a valid computed pair cannot fail because its fallback differs. Other
rules, such as naming and descriptions, continue to check the original tokens.

Lint runs with `tz lint` and normal builds. Schema and reference errors are
reported before transformation, with token IDs and source locations. Disabling
or downgrading recipe lint does not make invalid recipes buildable: generation
still requires valid recipes. Modes other than the default context are not
currently evaluated. See [how recipe linting works](../../docs/color-mix-linting.md).

## Types, schema, and plugin protocol

The package exports `ColorMixToken` (a color token with a required recipe),
`ColorMixValue` (the recipe), and `ColorMixValueSchema` (its Valibot schema).
`COLOR_MIX_EXTENSION` names the extension key; `COLOR_MIX_FORMAT` names the output
plugin protocol.

During the transform hook, the plugin publishes full-precision color values under
`format: 'terrazzo-color-mix'`, `input: {}`. Each transform's ID matches its token;
its value is a serialized OKLCH color, including alpha. The protocol uses a CSS
color string for interchange between plugins; token authors use structured data.
Colors stay in their original gamut until the consumer converts them.

Consumers query `getTransforms({ format: COLOR_MIX_FORMAT, input: {} })` and parse
the result with Terrazzo's `parseColor`. They must use Terrazzo's alias provenance
when replacing colors in composite tokens. The React Native plugin implements
this adapter without a runtime import of this package. Both packages currently
generate only the default context; alternate modes are not emitted.
