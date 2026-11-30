import type { Plugin } from '@terrazzo/parser';
import { tokenToColor } from '@terrazzo/token-tools';
import { serialize, to } from 'colorjs.io/fn';
import { createColorResolver } from './resolve.js';
import { createColorMixLint } from './lint.js';

export {
  COLOR_MIX_EXTENSION,
  ColorMixValueSchema,
  type ColorMixToken,
  type ColorMixValue,
} from './schema.js';
export { colorMixLintRules } from './lint.js';
export const COLOR_MIX_FORMAT = 'terrazzo-color-mix';

/** Evaluate color extensions and publish computed colors for output plugins. */
export default function colorMix(): Plugin {
  const lint = createColorMixLint();
  return {
    config: lint.config,
    lint: lint.rules,
    name: 'terrazzo-color-mix',
    enforce: 'pre',
    transform({ tokens, setTransform }) {
      const resolveColor = createColorResolver(tokens);
      for (const [id, token] of Object.entries(tokens)) {
        if (token.$type !== 'color') continue;
        const color = resolveColor(id);
        const source = tokenToColor(color);
        const oklch = to(source, 'oklch');
        const value = serialize(oklch, { precision: 17, inGamut: false });
        setTransform(id, { format: COLOR_MIX_FORMAT, value, input: {} });
      }
    },
  };
}
