import { defineConfig } from '@terrazzo/cli';
import reactNative from 'terrazzo-react-native';
import colorMix from 'terrazzo-color-mix';

export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './src/generated/',
  plugins: [colorMix(), reactNative()],
});
