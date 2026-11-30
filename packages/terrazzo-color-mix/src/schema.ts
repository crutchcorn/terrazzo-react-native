import type { AliasValue, ColorSpace, ColorToken } from '@terrazzo/parser';
import { COLOR_SPACE } from '@terrazzo/token-tools';
import * as v from 'valibot';

const reference = v.custom<AliasValue>(
  (value) => typeof value === 'string' && /^\{[^{}]+\}$/.test(value),
  'Expected a {token.reference}.',
);
const finiteNumber = v.pipe(v.number(), v.finite());
const numberOrReference = v.union([finiteNumber, reference]);
const colorSpace = v.custom<ColorSpace>(
  (value) => typeof value === 'string' && Object.hasOwn(COLOR_SPACE, value),
  'Expected a supported color space.',
);
// Inline channels and alpha may reference number tokens, so a recipe can build a
// color from a scale (for example, a lightness step, a chroma step, and a hue).
const channel = v.nullable(numberOrReference);
const alpha = v.union([
  v.pipe(finiteNumber, v.minValue(0), v.maxValue(1)),
  reference,
]);
const color = v.looseObject({
  colorSpace,
  components: v.tuple([channel, channel, channel]),
  alpha: v.optional(alpha, 1),
});
const adjustment = v.object({
  multiply: v.optional(numberOrReference),
  add: v.optional(numberOrReference),
});

export const COLOR_MIX_EXTENSION = 'terrazzo-color-mix';

/** Structured recipe stored on an ordinary color token's extensions. */
export const ColorMixValueSchema = v.object({
  colorSpace: v.optional(colorSpace, 'oklch'),
  colors: v.pipe(
    v.array(
      v.object({
        color: v.union([reference, color]),
        weight: v.optional(numberOrReference, 1),
      }),
    ),
    v.minLength(1),
    v.maxLength(2),
  ),
  hue: v.optional(
    v.picklist(['shorter', 'longer', 'increasing', 'decreasing', 'raw']),
    'shorter',
  ),
  adjust: v.optional(
    v.object({
      lightness: v.optional(adjustment),
      chroma: v.optional(adjustment),
      hue: v.optional(adjustment),
      alpha: v.optional(adjustment),
    }),
  ),
});

export type ColorMixValue = v.InferInput<typeof ColorMixValueSchema>;
export type ColorAdjustment = v.InferOutput<typeof adjustment>;
/** An inline recipe input, whose channels and alpha may reference number tokens. */
export type ColorMixInput = v.InferInput<typeof color>;
/** An inline input after schema defaults are applied. */
export type ParsedColorMixInput = v.InferOutput<typeof color>;

export interface ColorMixToken extends ColorToken {
  $extensions: Record<string, unknown> & {
    [COLOR_MIX_EXTENSION]: ColorMixValue;
  };
}
