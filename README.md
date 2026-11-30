# Terrazzo → React Native

Generate typed design tokens for React Native's `StyleSheet.create` with a
[Terrazzo plugin](https://terrazzo.app/docs/reference/plugin-api/). The generated
module contains plain values and has no runtime dependencies. Use it in Expo Go
with React Native's built-in styling API.

This repository is an initial scaffold. The plugin currently supports numbers,
pixel dimensions, sRGB colors, and aliases to those tokens in the default resolver
context. Other token types, units, and theme outputs still need implementation.

The [Expo example](examples/expo) demonstrates the complete path from
`tokens.json` through Terrazzo to native styles:

```tsx
import { StyleSheet } from 'react-native';
import { tokens } from './src/generated/tokens';

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens['color.surface'],
    padding: tokens['space.large'],
    borderRadius: tokens['radius.card'],
  },
});
```

To try it locally, follow [CONTRIBUTING.md](CONTRIBUTING.md), then run `pnpm dev`
and scan the QR code in Expo Go. Use `pnpm dev:web` for the browser preview.

See the [plugin usage](packages/terrazzo-react-native/README.md) and
[technical documentation](docs/README.md) for the current contract and workspace
structure. The package has not been published.
