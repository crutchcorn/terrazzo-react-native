import type {
  AliasValue,
  ColorValueNormalized,
  Plugin,
  TokenNormalizedSet,
} from '@terrazzo/parser';
import { COLOR_SPACE, tokenToColor } from '@terrazzo/token-tools';
import { serialize, to } from 'colorjs.io/fn';
import {
  interpolateUnclipped,
  type Coordinates,
  type UnclippedColor,
} from './interpolate.js';
import * as v from 'valibot';
import { ColorMixValueSchema, type ColorAdjustment } from './schema.js';

export {
  ColorMixValueSchema,
  type ColorMixToken,
  type ColorMixValue,
} from './schema.js';
export const COLOR_MIX_FORMAT = 'terrazzo-color-mix';

// Registered custom types cross Terrazzo's closed built-in TypeScript union here.
interface RuntimeToken {
  id: string;
  $type: string;
  $value: unknown;
  aliasChain: string[] | undefined;
  aliasOf: string | undefined;
}
type RuntimeTokens = Record<string, RuntimeToken>;
type ColorResolver = (id: string) => ColorValueNormalized;

function createColorResolver(sourceTokens: TokenNormalizedSet): ColorResolver {
  const tokens: RuntimeTokens = sourceTokens;
  const cache = new Map<string, ColorValueNormalized>();
  const active = new Set<string>();

  function referencedToken(reference: AliasValue): RuntimeToken {
    const id = reference.slice(1, -1);
    const token = tokens[id];
    if (!token) throw new Error(`Unknown token reference: ${reference}`);
    return token;
  }

  function number(value: number | AliasValue): number {
    if (typeof value === 'number') return value;
    const token = referencedToken(value);
    if (
      token.$type !== 'number' ||
      typeof token.$value !== 'number' ||
      !Number.isFinite(token.$value)
    )
      throw new Error(`${value} must reference a finite number token.`);
    return token.$value;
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
      const alias = token.aliasChain?.[0] ?? token.aliasOf;
      let value: ColorValueNormalized;
      if (alias) {
        value = resolveColor(alias);
      } else if (token.$type === 'color') {
        const colorToken = sourceTokens[id];
        if (!colorToken || colorToken.$type !== 'color')
          throw new Error(`Expected color token: ${id}`);
        value = colorToken.$value;
      } else if (token.$type === 'color-mix') {
        const definition = v.parse(ColorMixValueSchema, token.$value);
        const colors = definition.colors.map((stop) => {
          const color =
            typeof stop.color === 'string'
              ? resolveColor(referencedToken(stop.color).id)
              : stop.color;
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
        throw new Error(`{${id}} must reference a color or color-mix token.`);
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

/** Register the custom type and publish computed colors for output plugins. */
export default function colorMix(): Plugin {
  return {
    name: 'terrazzo-color-mix',
    enforce: 'pre',
    tokenTypes: { 'color-mix': 'color' },
    transform({ tokens, setTransform }) {
      const resolveColor = createColorResolver(tokens);
      for (const [id, token] of Object.entries(tokens)) {
        const type: string = token.$type;
        if (type !== 'color' && type !== 'color-mix') continue;
        const color = resolveColor(id);
        const source = tokenToColor(color);
        const oklch = to(source, 'oklch');
        const value = serialize(oklch, { precision: 17, inGamut: false });
        setTransform(id, { format: COLOR_MIX_FORMAT, value, input: {} });
      }
    },
  };
}
