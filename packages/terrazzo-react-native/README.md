# terrazzo-react-native

A starter [Terrazzo plugin](https://terrazzo.app/docs/reference/plugin-api/) that
generates tokens for React Native's `StyleSheet.create`. The generated TypeScript
module has no runtime dependencies and works in Expo Go.

This package is under development and has not been published. The
[workspace example](../../examples/expo) consumes it locally.

```ts
// terrazzo.config.ts
import { defineConfig } from '@terrazzo/cli';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './src/generated/',
  plugins: [reactNative()],
});
```

Run `tz build` to generate `src/generated/tokens.ts`. Import its named `tokens`
export and use a token's original ID as the key:

```tsx
import { StyleSheet } from 'react-native';
import { tokens } from './src/generated/tokens';

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens['color.surface'],
    padding: tokens['space.large'],
  },
});
```

Currently supported: numbers, px dimensions mapped to native logical units,
numeric sRGB colors as hex with alpha, and aliases to these values. Other types,
units, and color spaces fail explicitly. Only the default resolver context is
emitted; alternate modes and themes are not implemented yet. See the
[conversion contract](../../docs/workspace.md#conversion-contract) for details.
