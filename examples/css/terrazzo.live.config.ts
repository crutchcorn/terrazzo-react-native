import { defineConfig } from '@terrazzo/cli';
import css from '@terrazzo/plugin-css';
import colorMix from 'terrazzo-color-mix';
import { liveColorMixCSS } from 'terrazzo-color-mix/css';

// The same tokens as live expressions: each recipe recomputes in the browser
// when a page overrides one of its inputs. terrazzo.config.ts owns linting.
export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './dist/',
  plugins: [
    colorMix(),
    css({ filename: 'tokens.live.css', transform: liveColorMixCSS }),
  ],
  lint: { build: { enabled: false } },
});
