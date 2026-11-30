import { defineConfig } from '@terrazzo/cli';
import reactNative from 'terrazzo-react-native';

export default defineConfig({
  tokens: ['./tokens.json'],
  outDir: './src/generated/',
  plugins: [reactNative()],
});
