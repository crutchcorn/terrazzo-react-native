import type {
  AliasValue,
  ColorValueNormalized,
  TokenNormalized,
  TokenNormalizedSet,
} from '@terrazzo/parser';
import { COLOR_SPACE, tokenToColor } from '@terrazzo/token-tools';
import { to } from 'colorjs.io/fn';
import {
  interpolateUnclipped,
  type Coordinates,
  type UnclippedColor,
} from './interpolate.js';
import * as v from 'valibot';
import {
  COLOR_MIX_EXTENSION,
  ColorMixValueSchema,
  type ColorAdjustment,
  type ParsedColorMixInput,
} from './schema.js';

type ColorResolver = (id: string) => ColorValueNormalized;

function referencedToken(
  tokens: TokenNormalizedSet,
  reference: AliasValue,
): TokenNormalized {
  const id = reference.slice(1, -1);
  const token = tokens[id];
  if (!token) throw new Error(`Unknown token reference: ${reference}`);
  return token;
}

function resolveNumber(
  tokens: TokenNormalizedSet,
  value: number | AliasValue,
): number {
  if (typeof value === 'number') return value;
  const token = referencedToken(tokens, value);
  if (
    token.$type !== 'number' ||
    typeof token.$value !== 'number' ||
    !Number.isFinite(token.$value)
  )
    throw new Error(`${value} must reference a finite number token.`);
  return token.$value;
}

/** Replace an inline input's number references with their values. */
export function resolveInlineColor(
  tokens: TokenNormalizedSet,
  color: ParsedColorMixInput,
): ColorValueNormalized {
  const [first, second, third] = color.components.map((channel) =>
    channel === null ? null : resolveNumber(tokens, channel),
  );
  const alpha = resolveNumber(tokens, color.alpha);
  if (alpha < 0 || alpha > 1)
    throw new Error(`Color alpha must be between 0 and 1; received ${alpha}.`);
  return {
    ...color,
    components: [first ?? null, second ?? null, third ?? null],
    alpha,
  };
}

export function createColorResolver(tokens: TokenNormalizedSet): ColorResolver {
  const cache = new Map<string, ColorValueNormalized>();
  const active = new Set<string>();

  function number(value: number | AliasValue): number {
    return resolveNumber(tokens, value);
  }

  function adjust(value: number | null, operation: ColorAdjustment): number {
    const multiply = number(operation.multiply ?? 1);
    const add = number(operation.add ?? 0);
    const result = (value ?? 0) * multiply + add;
    if (!Number.isFinite(result))
      throw new Error('Color adjustment must produce a finite number.');
    return result;
  }

  function resolveColor(id: string): ColorValueNormalized {
    const cached = cache.get(id);
    if (cached) return cached;
    const token = tokens[id];
    if (!token) throw new Error(`Unknown token reference: {${id}}`);
    if (active.has(id)) {
      const chain = [...active, id].join(' -> ');
      throw new Error(`Circular color-mix reference: ${chain}`);
    }
    active.add(id);
    try {
      if (token.$type !== 'color')
        throw new Error(`{${id}} must reference a color token.`);
      const alias = token.aliasChain?.[0] ?? token.aliasOf;
      const extensions = token.$extensions;
      const hasRecipe =
        extensions && Object.hasOwn(extensions, COLOR_MIX_EXTENSION);
      let value: ColorValueNormalized;
      // A token's own recipe takes precedence over its $value fallback alias.
      if (hasRecipe) {
        const definition = v.parse(
          ColorMixValueSchema,
          extensions[COLOR_MIX_EXTENSION],
        );
        const colors = definition.colors.map((stop) => {
          const color =
            typeof stop.color === 'string'
              ? resolveColor(referencedToken(tokens, stop.color).id)
              : resolveInlineColor(tokens, stop.color);
          const weight = number(stop.weight);
          if (weight < 0)
            throw new Error('Color weights must be non-negative.');
          const source = tokenToColor(color);
          const unclipped: UnclippedColor = {
            space: source.space.id,
            coords: source.coords,
            alpha: source.alpha ?? 1,
          };
          return { unclipped, weight };
        });
        const first = colors[0];
        if (!first) throw new Error('At least one color is required.');
        const second = colors[1];
        const largestWeight = Math.max(first.weight, second?.weight ?? 0);
        if (largestWeight <= 0)
          throw new Error('Color weights must have a positive total.');
        // Scale first so valid large finite weights cannot overflow their sum.
        const firstWeight = first.weight / largestWeight;
        const secondWeight = (second?.weight ?? 0) / largestWeight;
        const space = COLOR_SPACE[definition.colorSpace].id;
        const proportion = secondWeight / (firstWeight + secondWeight);
        const mixed = second
          ? interpolateUnclipped(first.unclipped, second.unclipped, {
              space,
              amount: proportion,
              hue: definition.hue,
            })
          : first.unclipped;
        const mixedCoordinates: Coordinates = [...mixed.coords];
        const mixedColor = {
          space: mixed.space,
          coords: mixedCoordinates,
          alpha: mixed.alpha,
        };
        const oklch = to(mixedColor, 'oklch');
        if (definition.adjust) {
          const adjustments = definition.adjust;
          if (adjustments.lightness)
            oklch.coords[0] = adjust(oklch.coords[0], adjustments.lightness);
          if (adjustments.chroma)
            oklch.coords[1] = adjust(oklch.coords[1], adjustments.chroma);
          if (adjustments.hue)
            oklch.coords[2] = adjust(oklch.coords[2], adjustments.hue);
          if (adjustments.alpha)
            oklch.alpha = adjust(oklch.alpha, adjustments.alpha);
        }
        value = {
          colorSpace: 'oklch',
          components: [...oklch.coords],
          alpha: Math.min(1, Math.max(0, oklch.alpha ?? 1)),
        };
      } else {
        // Follow the immediate alias so intermediate tokens' recipes are retained.
        value = alias ? resolveColor(alias) : token.$value;
      }
      cache.set(id, value);
      return value;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`${id}: ${message}`, { cause });
    } finally {
      active.delete(id);
    }
  }
  return resolveColor;
}
