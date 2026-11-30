import { defineConfig } from '@terrazzo/cli';
import { RECOMMENDED_CONFIG } from '@terrazzo/parser';
import reactNative from 'terrazzo-react-native';
import colorMix from 'terrazzo-color-mix';

export default defineConfig({
  tokens: ['./tokens.resolver.json'],
  outDir: './src/generated/',
  plugins: [
    colorMix(),
    reactNative({
      contexts: { light: { theme: 'light' }, dark: { theme: 'dark' } },
    }),
  ],
  lint: {
    rules: {
      ...RECOMMENDED_CONFIG,
      'core/max-gamut': ['error', { gamut: 'srgb' }],
      'color-mix/valid-recipe': 'error',
      'color-mix/valid-color': 'error',
      'color-mix/max-gamut': ['error', { gamut: 'srgb' }],
      'color-mix/min-contrast': [
        'error',
        { pairs: [{ foreground: 'color.ink', background: 'color.tint' }] },
      ],
    },
  },
});
