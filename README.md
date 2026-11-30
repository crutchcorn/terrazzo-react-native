# Terrazzo → React Native

Generate typed design tokens for React Native's `StyleSheet.create` with a
[Terrazzo plugin](https://terrazzo.app/docs/reference/plugin-api/). The generated
module contains plain values and has no runtime dependencies. Use it in Expo Go
with React Native's built-in styling API.

The plugin supports colors (including OKLCH and Display P3), numbers, px/rem
dimensions, font families and weights, typography, borders, stroke styles,
shadows, gradients, and aliases, with optional light, dark, or other resolver
contexts generated alongside the default. Colors are
converted to sRGB during generation; the app needs no color conversion library.

The optional [`terrazzo-color-mix`](packages/terrazzo-color-mix/README.md) package
adds structured mix recipes in `$extensions["terrazzo-color-mix"]` on normal
color tokens for interpolation and OKLCH equations. The Expo example registers
both plugins and runs with unmodified Terrazzo. Each mix keeps a valid `$value`
fallback for tools that don't consume the extension. The same recipes can generate
CSS with `@terrazzo/plugin-css` and the package's
[CSS adapter](packages/terrazzo-color-mix/README.md#css-output); see the
[CSS token example](examples/css/README.md).

The [Expo example](examples/expo) demonstrates the complete path from
token files through Terrazzo to native styles, with light and dark themes:

```tsx
import { StyleSheet } from 'react-native';
import { tokens } from './src/generated/tokens';

const styles = StyleSheet.create({
  card: {
    ...tokens['border.card'],
    ...tokens['shadow.card'],
    backgroundColor: tokens['color.surface'],
    padding: tokens['space.large'],
    borderRadius: tokens['radius.card'],
  },
  title: {
    ...tokens['typography.title'],
    color: tokens['color.ink'],
  },
});
```

To try it locally, follow [CONTRIBUTING.md](CONTRIBUTING.md), then run `pnpm dev`
and scan the QR code in Expo Go. Use `pnpm dev:web` for the browser preview.

See the [plugin usage](packages/terrazzo-react-native/README.md) and
[technical documentation](docs/README.md) for the current contract and workspace
structure. Both packages are published to npm.

The example targets Expo SDK 58. Shadows use React Native's `boxShadow`, and
gradients use `backgroundImage`; see the [compatibility notes](docs/workspace.md#native-api-compatibility).
