# terrazzo-color-mix

Define computed colors with a structured `$type: "color-mix"` token. This package
owns the token type, its Valibot schema, TypeScript types, and a Terrazzo plugin
that evaluates mixes and publishes colors for output plugins.

`color-mix` is a custom type, not a standard DTCG type. Terrazzo 2.11.0 needs this
repository's [parser patch](../../patches/README.md) to allow mix references in
standard color fields, including borders, shadows, and gradients. Installing the
package alone doesn't add that parser capability. This package is unpublished.

Register the producer alongside an output plugin:

```ts
import { defineConfig } from '@terrazzo/cli';
import colorMix from 'terrazzo-color-mix';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.json'],
  plugins: [colorMix(), reactNative()],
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
    "$type": "color-mix",
    "$value": {
      "colorSpace": "oklch",
      "colors": [
        { "color": "{brand}", "weight": 0.15 },
        { "color": "{surface}", "weight": 0.85 }
      ]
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

## OKLCH equations

Use one input color to derive a variation. Adjustments run in OKLCH, independently
of the interpolation space:

```json
{
  "$type": "color-mix",
  "$value": {
    "colors": [{ "color": "{brand}" }],
    "adjust": {
      "lightness": { "multiply": 0.8 },
      "chroma": { "multiply": 0.5 },
      "hue": { "add": 20 },
      "alpha": { "multiply": 0.5 }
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

## Types, schema, and plugin protocol

The package exports `ColorMixToken`, `ColorMixValue`, and `ColorMixValueSchema`
for authors and tooling, plus `COLOR_MIX_FORMAT` for output plugins.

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
