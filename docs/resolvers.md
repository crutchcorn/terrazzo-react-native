# Using resolver contexts in React Native and CSS

Use a [Terrazzo resolver](https://terrazzo.app/docs/guides/resolvers/) to share
tokens across themes or other variants. `terrazzo-color-mix` evaluates recipes
with each context's inputs. `terrazzo-react-native` can export named context
overrides, and the official CSS plugin can write a selector for each context.
The same source files serve both outputs.

## Define the tokens and resolver

Start with three files beside your `terrazzo.config.ts`. `tokens.json` holds
shared tokens and the light theme's default colors:

```json
{
  "color": {
    "$type": "color",
    "surface": { "$value": { "colorSpace": "srgb", "components": [1, 1, 1] } },
    "ink": { "$value": { "colorSpace": "srgb", "components": [0, 0, 0] } },
    "tint": {
      "$value": "{color.surface}",
      "$extensions": {
        "terrazzo-color-mix": {
          "colorSpace": "oklch",
          "colors": [
            { "color": "{color.ink}", "weight": 1 },
            { "color": "{color.surface}", "weight": 3 }
          ]
        }
      }
    }
  },
  "space": {
    "page": { "$type": "dimension", "$value": { "value": 16, "unit": "px" } }
  }
}
```

`tokens.dark.json` overrides the inputs to that recipe:

```json
{
  "color": {
    "$type": "color",
    "surface": { "$value": { "colorSpace": "srgb", "components": [0, 0, 0] } },
    "ink": { "$value": { "colorSpace": "srgb", "components": [1, 1, 1] } }
  }
}
```

`tokens.resolver.json` combines the foundation with a `theme` modifier:

```json
{
  "version": "2025.10",
  "resolutionOrder": [
    {
      "type": "set",
      "name": "foundation",
      "sources": [{ "$ref": "./tokens.json" }]
    },
    {
      "type": "modifier",
      "name": "theme",
      "default": "light",
      "contexts": {
        "light": [],
        "dark": [{ "$ref": "./tokens.dark.json" }]
      }
    }
  ]
}
```

Later entries in `resolutionOrder` override earlier entries. The empty light
context keeps the foundation; dark replaces its surface and ink. References
resolve within the selected context, so `color.tint` recomputes without copying
its recipe into the dark file. A context may also override a recipe itself.
Keep a valid color or color alias in `$value` for tools that don't understand the
extension. See the [recipe format](../packages/terrazzo-color-mix/README.md).

## Generate React Native themes

Install the build-time packages in your consuming project:

```sh
pnpm add -D @terrazzo/cli @terrazzo/parser terrazzo-color-mix terrazzo-react-native
```

Point `tokens` at the resolver file and name the contexts to export:

```ts
// terrazzo.config.ts
import { defineConfig } from '@terrazzo/cli';
import colorMix from 'terrazzo-color-mix';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.resolver.json'],
  outDir: './src/generated/',
  plugins: [
    colorMix(),
    reactNative({
      contexts: {
        light: { theme: 'light' },
        dark: { theme: 'dark' },
      },
    }),
  ],
  lint: {
    rules: {
      'core/valid-color': 'error',
      'color-mix/valid-recipe': 'error',
      'color-mix/valid-color': 'error',
    },
  },
});
```

Run `pnpm exec tz build`. The generated `src/generated/tokens.ts` exports:

- `tokens`: all selected tokens from the resolver's default context, including
  computed recipes.
- `contexts`: one object per configured name. Each object has the same keys:
  tokens whose converted value differs from the default in **any** configured
  context. Shared values such as `space.page` are absent from these objects.

In this example, every context object contains `color.surface`, `color.ink`, and
`color.tint`. Borders, shadows, and gradients that reference themed colors also
appear when their converted values change. A context identical to the default
still contains these keys, populated with its own values. Without the `contexts`
option, the module exports only `tokens`.

Combine each context with the defaults before creating styles. This makes every
token available even when it has the same value in every context:

```tsx
import { StyleSheet, Text, View, useColorScheme } from 'react-native';
import { contexts, tokens } from './src/generated/tokens';

type Theme = (typeof contexts)[keyof typeof contexts];

function createStyles(context: Theme) {
  const values = { ...tokens, ...context };
  return StyleSheet.create({
    card: {
      backgroundColor: values['color.tint'],
      padding: values['space.page'],
    },
    title: { color: values['color.ink'] },
  });
}

const stylesByTheme = {
  light: createStyles(contexts.light),
  dark: createStyles(contexts.dark),
};

export function Card() {
  const theme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const styles = stylesByTheme[theme];
  return (
    <View style={styles.card}>
      <Text style={styles.title}>A themed card</Text>
    </View>
  );
}
```

The generated module contains plain values and no runtime dependencies. Theme
selection belongs to the app; no additional styling library is required. The
[Expo example](../examples/expo/README.md) demonstrates themed borders, shadows,
and gradients as well.

Context names such as `light` and `dark` are your exported keys. Their values are
resolver inputs: the keys must match modifier names and the values must match
context names in the resolver. For multiple modifiers, supply each selection,
for example `{ theme: 'dark', density: 'compact' }`, or give the omitted modifier
a default. Define defaults for modifiers used by the baseline `tokens` export.

For a shared web/native token source, use `include`, `exclude`, or
`unsupported: 'skip'` on `reactNative()` to select native output. Filters apply
to every exported context while references can still resolve through excluded
tokens. Skipping unsupported types doesn't suppress errors in supported types
or recipe validation. See the [native options](../packages/terrazzo-react-native/README.md).

## Generate CSS for the same contexts

Install `@terrazzo/plugin-css` as a development dependency. In the configuration
above, add these imports and replace `reactNative(...)` with this CSS plugin, or
add it alongside the native plugin to generate both outputs:

```ts
import css from '@terrazzo/plugin-css';
import colorMixCSS from 'terrazzo-color-mix/css';

const cssOutput = css({
  filename: 'tokens.css',
  transform: colorMixCSS,
  permutations: [
    {
      input: { theme: 'light' },
      prepare: (contents) => `:root {\n${contents}\n}`,
    },
    {
      input: { theme: 'dark' },
      prepare: (contents) => `[data-theme="dark"] {\n${contents}\n}`,
    },
  ],
});
```

Register `cssOutput` in `plugins` beside `colorMix()`. Each permutation evaluates
recipes against that context's tokens. Import the generated stylesheet and use
`var(--color-tint)`; setting `data-theme="dark"` on the root element selects
the dark values. Output paths remain relative to the configured `outDir`.

For browser-evaluated expressions, replace the transform with the named
`liveColorMixCSS` export from `terrazzo-color-mix/css`. It writes `color-mix()`
and, for some adjustments, relative color expressions. Referenced color and
number tokens must also be emitted as CSS variables. See
[live CSS output](../packages/terrazzo-color-mix/README.md#live-css-output) for
browser requirements and recipe restrictions, and the
[CSS example](../examples/css/README.md) for runnable configurations.

## Validation and limits

- Use a `.resolver.json` file for these context configurations. React Native's
  context exports and the producer's per-context transforms target resolver
  inputs. Alternate legacy `$extensions.mode` values aren't emitted by the
  native plugin, and the computed CSS adapter rejects them. The live CSS adapter
  also supports legacy modes.
- Every selected native token must exist in the default context and every
  configured context. Invalid inputs and missing tokens fail generation with
  the context name. Put shared token definitions in the foundation, then
  override their values in contexts.
- The producer evaluates every permutation Terrazzo enumerates, even if native
  output selects fewer contexts. Terrazzo's `permutationLimit` defaults to 1,000;
  above it, the producer publishes only default-context colors. Native generation
  then fails when a requested context has no published colors. Keep the resolver
  within that limit or deliberately raise `permutationLimit` in the Terrazzo
  config to cover it. The computed CSS adapter evaluates its explicitly
  configured permutations independently.
- Lint rules currently inspect the default context. A build also validates
  recipes in every context the producer evaluates, so invalid references,
  weights, or cycles elsewhere still fail generation. Gamut and contrast policy
  checks aren't automatically repeated for other contexts; a passing default
  check doesn't establish those policies for every theme. See
  [color-mix linting](color-mix-linting.md).
