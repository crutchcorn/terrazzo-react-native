import type { TokenNormalized, TokenTransformed } from '@terrazzo/parser';
import {
  transformCSSValue,
  type TransformCSSValueOptions,
} from '@terrazzo/token-tools/css';
import { createColorResolver } from './resolve.js';
import { COLOR_MIX_EXTENSION } from './schema.js';

export { default as liveColorMixCSS } from './live-css.js';

/**
 * Use as @terrazzo/plugin-css's transform option to write each recipe's computed
 * color. With `permutations`, each resolver context evaluates its own recipes.
 */
export default function colorMixCSS(
  token: TokenNormalized,
  options: TransformCSSValueOptions,
): TokenTransformed['value'] | undefined {
  // Legacy modes reuse the default token set for every mode, so a recipe would
  // silently compute its default value everywhere. Resolver permutations don't.
  if (Object.keys(token.mode).some((mode) => mode !== '.')) {
    throw new Error(
      'terrazzo-color-mix/css does not support alternate legacy modes; use resolver contexts with CSS permutations or liveColorMixCSS.',
    );
  }
  if (
    token.$type !== 'color' ||
    !token.$extensions ||
    !Object.hasOwn(token.$extensions, COLOR_MIX_EXTENSION)
  )
    return undefined;

  const resolveColor = createColorResolver(options.tokensSet);
  const value = resolveColor(token.id);
  // This token's alias describes its fallback. Its recipe owns the CSS value;
  // ordinary aliases and composite references keep using Terrazzo's CSS vars.
  const computed: TokenNormalized = {
    ...token,
    $value: value,
    aliasOf: undefined,
    aliasChain: undefined,
    partialAliasOf: undefined,
  };
  return transformCSSValue(computed, options);
}
