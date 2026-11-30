# terrazzo-react-native

A [Terrazzo plugin](https://terrazzo.app/docs/reference/plugin-api/) that
generates tokens for React Native's `StyleSheet.create`. The generated TypeScript
module has no runtime dependencies and works in Expo Go.

Install it with `@terrazzo/cli` and `@terrazzo/parser`. The
[workspace example](../../examples/expo) shows a complete Expo app.

```ts
// terrazzo.config.ts
import { defineConfig } from '@terrazzo/cli';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './src/generated/',
  plugins: [reactNative({ rootFontSize: 16, gradientAngle: 180 })],
});
```

Run `tz build` to generate `src/generated/tokens.ts`. Import its named `tokens`
export and use a token's original ID as the key:

```tsx
import { StyleSheet } from 'react-native';
import { tokens } from './src/generated/tokens';

const styles = StyleSheet.create({
  card: {
    ...tokens['border.card'],
    ...tokens['shadow.card'],
    backgroundColor: tokens['color.surface'],
    padding: tokens['space.large'],
  },
  title: {
    ...tokens['typography.title'],
    color: tokens['color.ink'],
  },
  gradient: {
    ...tokens['gradient.surface'],
  },
});
```

Scalar tokens produce primitive values. Typography, border, shadow, and gradient
tokens produce style objects to spread into `StyleSheet.create`.

For structured color mixes and OKLCH equations, register
[`terrazzo-color-mix`](../terrazzo-color-mix/README.md) alongside this plugin:

```ts
plugins: [colorMix(), reactNative()];
```

The optional producer evaluates `$extensions["terrazzo-color-mix"]` recipes on
ordinary `$type: "color"` tokens. This plugin reads its shared transforms and
propagates computed colors through aliases, borders, shadows, and gradients. It
has no runtime dependency on the producer; installation alone doesn't activate
it. Without the producer, tokens use their valid `$value` fallbacks. No parser
patch or separate preparation command is required.

| Token         | Generated value                                                       |
| ------------- | --------------------------------------------------------------------- |
| `color`       | sRGB hex with alpha, converted from Terrazzo's supported color spaces |
| `number`      | Number                                                                |
| `dimension`   | Logical units: px directly; rem × `rootFontSize` (default 16)         |
| `fontFamily`  | First name from the font stack                                        |
| `fontWeight`  | Numeric weight, including normalized named weights                    |
| `strokeStyle` | `solid`, `dashed`, or `dotted`                                        |
| `typography`  | Native text style, including absolute line height                     |
| `border`      | `borderWidth`, `borderColor`, and `borderStyle`                       |
| `shadow`      | `boxShadow` string retaining layers, inset, spread, and alpha         |
| `gradient`    | `backgroundImage` linear gradient; default direction is 180°          |

`rootFontSize` must be positive and finite. `gradientAngle` must be finite; it
supplies the direction absent from DTCG gradient tokens. Both options apply to
all tokens in a build. Typography letter spacing and dimension line heights can
use em relative to that typography token's font size. Standalone em values lack
this context and are rejected.

Font availability and loading belong to the consuming app. A font stack chooses
its first name; it does not create runtime fallback behavior. The Expo example
selects an appropriate built-in system font for each platform.

Shadows require React Native's New Architecture `boxShadow` API. Android supports
outset shadows on Android 9+ and inset shadows on Android 10+. Gradients require
`backgroundImage` support; the example uses Expo SDK 58 / React Native 0.88.
Generated modules need no runtime dependencies or additional styling solution.

Custom dash patterns, unsupported border styles, and typography properties with
no native mapping fail with the token ID in the error. Duration, cubic Bézier,
transition, boolean, string, and link tokens have no direct style mapping and
also fail by default. Pass `unsupported: 'skip'` to leave those types out, or
choose tokens by ID:

```ts
reactNative({
  include: ['color.*', 'space.*', 'typography.*'],
  exclude: ['color.ramp.*'],
  unsupported: 'skip',
});
```

`include` and `exclude` take Terrazzo's token ID globs, as in
`@terrazzo/plugin-css`. They decide which tokens appear in the module; an
included alias still resolves through excluded tokens. Unlike Terrazzo's
`ignore.tokens`, they don't remove tokens from other plugins' output. See the
[conversion contract](../../docs/workspace.md#conversion-contract) for color,
typography, and platform details.

## Themes and other resolver contexts

The [resolver guide](../../docs/resolvers.md) walks through token files,
configuration, and theme selection with `StyleSheet.create`.

With a [DTCG resolver](https://www.designtokens.org/tr/2025.10/resolver/), name
the contexts to generate. `tokens` keeps the default context, and `contexts`
holds the tokens whose value differs in any named context, with the same keys in
each:

```ts
reactNative({
  contexts: { light: { theme: 'light' }, dark: { theme: 'dark' } },
});
```

```tsx
import { useColorScheme } from 'react-native';
import { contexts, tokens } from './src/generated/tokens';

const theme = contexts[useColorScheme() === 'dark' ? 'dark' : 'light'];
// theme['color.surface'], with tokens['space.large'] for values every context shares
```

With `colorMix()` registered, recipes are evaluated in each context, so a tint
mixed from a themed surface has its own value per theme. Every context must
define the same tokens; an invalid context input, or a token that only some
contexts define, fails with its name.
