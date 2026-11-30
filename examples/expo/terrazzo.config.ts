import { defineConfig } from '@terrazzo/cli';
import reactNative from 'terrazzo-react-native';
import colorMix, { colorMixLintRules } from 'terrazzo-color-mix';

export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './src/generated/',
  plugins: [colorMix(), reactNative()],
  lint: {
    rules: colorMixLintRules({
      'core/max-gamut': ['error', { gamut: 'srgb' }],
      'a11y/min-contrast': [
        'error',
        { pairs: [{ foreground: 'color.ink', background: 'color.tint' }] },
      ],
    }),
  },
});
