import type {
  Plugin,
  ResolverInput,
  TokenNormalizedSet,
} from '@terrazzo/parser';
import { tokenToColor } from '@terrazzo/token-tools';
import { serialize, to } from 'colorjs.io/fn';
import { createColorResolver } from './resolve.js';
import { createColorMixLint } from './lint.js';

export {
  COLOR_MIX_EXTENSION,
  ColorMixValueSchema,
  type ColorMixInput,
  type ColorMixToken,
  type ColorMixValue,
} from './schema.js';
export const COLOR_MIX_FORMAT = 'terrazzo-color-mix';

/** Evaluate color extensions and publish computed colors for output plugins. */
export default function colorMix(): Plugin {
  const lint = createColorMixLint();
  return {
    config: lint.config,
    lint: lint.rules,
    name: 'terrazzo-color-mix',
    enforce: 'pre',
    transform({ tokens, resolver, setTransform }) {
      function publish(set: TokenNormalizedSet, input: ResolverInput): void {
        const resolveColor = createColorResolver(set);
        for (const [id, token] of Object.entries(set)) {
          if (token.$type !== 'color') continue;
          const color = resolveColor(id);
          const source = tokenToColor(color);
          const oklch = to(source, 'oklch');
          const value = serialize(oklch, { precision: 17, inGamut: false });
          setTransform(id, { format: COLOR_MIX_FORMAT, value, input });
        }
      }
      publish(tokens, {});
      // Each resolver context evaluates its own recipes. Terrazzo omits the
      // permutation list for resolvers too large to enumerate.
      const defaultID = resolver.getPermutationID({});
      for (const input of resolver.listPermutations?.() ?? []) {
        if (resolver.getPermutationID(input) === defaultID) continue;
        publish(resolver.apply(input), input);
      }
    },
  };
}
