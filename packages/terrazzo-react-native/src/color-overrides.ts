import type {
  ColorValueNormalized,
  TokenNormalized,
  TokenNormalizedSet,
} from '@terrazzo/parser';

type ColorOverrides = ReadonlyMap<string, ColorValueNormalized>;

/** Apply a color producer's values using Terrazzo's alias provenance. */
export function applyColorOverrides(
  token: TokenNormalized,
  tokens: TokenNormalizedSet,
  colors: ColorOverrides,
): TokenNormalized {
  if (colors.size === 0) return token;
  const origin = tokens[token.aliasOf ?? ''] ?? token;
  switch (token.$type) {
    case 'color':
      return { ...token, $value: colors.get(token.id) ?? token.$value };
    case 'border': {
      if (origin.$type !== 'border') return token;
      const reference = origin.partialAliasOf?.color;
      const color = reference ? colors.get(reference) : undefined;
      return color ? { ...token, $value: { ...token.$value, color } } : token;
    }
    case 'shadow': {
      if (origin.$type !== 'shadow') return token;
      const shadows = token.$value.map((shadow, index) => {
        const aliases = origin.partialAliasOf?.[index];
        const reference =
          aliases && typeof aliases === 'object' ? aliases.color : undefined;
        const color = reference ? colors.get(reference) : undefined;
        return color ? { ...shadow, color } : shadow;
      });
      return { ...token, $value: shadows };
    }
    case 'gradient': {
      if (origin.$type !== 'gradient') return token;
      const stops = token.$value.map((stop, index) => {
        const reference = origin.partialAliasOf?.[index]?.color;
        const color = reference ? colors.get(reference) : undefined;
        return color ? { ...stop, color } : stop;
      });
      return { ...token, $value: stops };
    }
    default:
      return token;
  }
}
