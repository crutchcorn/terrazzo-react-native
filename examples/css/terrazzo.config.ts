import { defineConfig } from '@terrazzo/cli';
import { RECOMMENDED_CONFIG } from '@terrazzo/parser';
import css from '@terrazzo/plugin-css';
import colorMix from 'terrazzo-color-mix';
import colorMixCSS from 'terrazzo-color-mix/css';

export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './dist/',
  plugins: [
    colorMix(),
    css({ filename: 'tokens.css', transform: colorMixCSS }),
  ],
  lint: {
    rules: {
      ...RECOMMENDED_CONFIG,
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
