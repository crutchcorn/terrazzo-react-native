import type {
  AliasValue,
  TokenNormalized,
  TokenTransformed,
} from '@terrazzo/parser';
import type { TransformCSSValueOptions } from '@terrazzo/token-tools/css';
import * as v from 'valibot';
import {
  COLOR_MIX_EXTENSION,
  ColorMixValueSchema,
  type ColorAdjustment,
  type ParsedColorMixInput,
} from './schema.js';

type Operand = number | AliasValue;
type Recipe = v.InferOutput<typeof ColorMixValueSchema>;
type Adjustments = NonNullable<Recipe['adjust']>;

/** A CSS color, plus its OKLCH channels when it is an inline OKLCH color. */
interface LiveColor {
  css: string;
  oklch?: Channels;
}
interface Channels {
  lightness: string;
  chroma: string;
  hue: string;
  alpha: string;
}

// Terrazzo color space IDs and their CSS syntax. `okhsv` and `lab-d65` have none.
const functionSpaces: Record<string, string> = {
  hsl: 'hsl',
  hwb: 'hwb',
  lab: 'lab',
  lch: 'lch',
  oklab: 'oklab',
  oklch: 'oklch',
};
const predefinedSpaces = new Set([
  'a98-rgb',
  'display-p3',
  'prophoto-rgb',
  'rec2020',
  'srgb',
  'srgb-linear',
  'xyz',
  'xyz-d50',
  'xyz-d65',
]);
const polarSpaces = new Set(['hsl', 'hwb', 'lch', 'oklch']);
const keywords = {
  lightness: 'l',
  chroma: 'c',
  hue: 'h',
  alpha: 'alpha',
} as const;

function number(value: number): string {
  // Ten significant digits keep generated CSS readable without visible drift.
  return String(Number(value.toPrecision(10)));
}

function hasRecipe(token: TokenNormalized): boolean {
  return (
    !!token.$extensions && Object.hasOwn(token.$extensions, COLOR_MIX_EXTENSION)
  );
}

/**
 * Use as @terrazzo/plugin-css's transform option to write each recipe as a CSS
 * expression over the custom properties it references, so the browser
 * recomputes it wherever an input is overridden (a theme, a palette, or an
 * inline style).
 */
export default function liveColorMixCSS(
  token: TokenNormalized,
  options: TransformCSSValueOptions,
): TokenTransformed['value'] | undefined {
  if (token.$type !== 'color' || !hasRecipe(token)) return undefined;
  try {
    const recipe = v.parse(
      ColorMixValueSchema,
      token.$extensions?.[COLOR_MIX_EXTENSION],
    );
    return liveRecipe(recipe, options);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${token.id}: ${message}`, { cause });
  }
}

function liveRecipe(recipe: Recipe, options: TransformCSSValueOptions): string {
  const { transformAlias } = options;
  if (!transformAlias)
    throw new Error(
      'liveColorMixCSS requires a CSS plugin with transformAlias.',
    );
  const alias = (token: TokenNormalized): string => transformAlias(token);

  function referenced(reference: AliasValue): TokenNormalized {
    const id = reference.slice(1, -1);
    const token = options.tokensSet[id];
    if (!token) throw new Error(`Unknown token reference: ${reference}`);
    return token;
  }

  function operand(value: Operand): string {
    if (typeof value === 'number') return number(value);
    const token = referenced(value);
    if (token.$type !== 'number')
      throw new Error(`${value} must reference a finite number token.`);
    return alias(token);
  }

  function inputColor(color: AliasValue | ParsedColorMixInput): LiveColor {
    if (typeof color === 'string') {
      const token = referenced(color);
      if (token.$type !== 'color')
        throw new Error(`${color} must reference a color token.`);
      return { css: alias(token) };
    }
    const [first, second, third] = color.components.map((channel) =>
      channel === null ? 'none' : operand(channel),
    ) as [string, string, string];
    const alpha = operand(color.alpha);
    const suffix = alpha === '1' ? '' : ` / ${alpha}`;
    const fn = functionSpaces[color.colorSpace];
    if (fn) {
      const css = `${fn}(${first} ${second} ${third}${suffix})`;
      return fn === 'oklch'
        ? {
            css,
            oklch: { lightness: first, chroma: second, hue: third, alpha },
          }
        : { css };
    }
    if (!predefinedSpaces.has(color.colorSpace))
      throw new Error(`${color.colorSpace} has no CSS color syntax.`);
    return {
      css: `color(${color.colorSpace} ${first} ${second} ${third}${suffix})`,
    };
  }

  function mixed(): LiveColor {
    const [first, second] = recipe.colors;
    if (!first) throw new Error('At least one color is required.');
    const a = inputColor(first.color);
    if (!second) return a;
    const b = inputColor(second.color);
    const space = recipe.colorSpace;
    if (!functionSpaces[space] && !predefinedSpaces.has(space))
      throw new Error(`${space} is not a CSS interpolation space.`);
    let method = '';
    if (polarSpaces.has(space) && recipe.hue !== 'shorter') {
      if (recipe.hue === 'raw')
        throw new Error('CSS has no raw hue interpolation method.');
      method = ` ${recipe.hue} hue`;
    }
    const [p, q] = percentages(first.weight, second.weight);
    return {
      css: `color-mix(in ${space}${method}, ${a.css} ${p}, ${b.css} ${q})`,
    };
  }

  // Weights are relative, but CSS fades a mix whose percentages total less than
  // 100%, so write normalized percentages.
  function percentages(first: Operand, second: Operand): [string, string] {
    if (typeof first === 'number' && typeof second === 'number') {
      if (first < 0 || second < 0)
        throw new Error('Color weights must be non-negative.');
      const total = first + second;
      if (total <= 0)
        throw new Error('Color weights must have a positive total.');
      const share = (first / total) * 100;
      return [`${number(share)}%`, `${number(100 - share)}%`];
    }
    const a = operand(first);
    const b = operand(second);
    return [
      `calc(${a} / (${a} + ${b}) * 100%)`,
      `calc(${b} / (${a} + ${b}) * 100%)`,
    ];
  }

  function channel(input: string, operation: ColorAdjustment | undefined) {
    if (!operation) return input;
    const multiply = operation.multiply ?? 1;
    const add = operation.add ?? 0;
    if (multiply === 0) return operand(add);
    const source = input === 'none' ? '0' : input;
    const literal = Number(source);
    if (
      source.trim() !== '' &&
      Number.isFinite(literal) &&
      typeof multiply === 'number' &&
      typeof add === 'number'
    )
      return number(literal * multiply + add);
    const scaled = multiply === 1 ? source : `${source} * ${operand(multiply)}`;
    let sum = scaled;
    if (typeof add !== 'number') sum = `${scaled} + ${operand(add)}`;
    else if (add > 0) sum = `${scaled} + ${number(add)}`;
    else if (add < 0) sum = `${scaled} - ${number(-add)}`;
    return sum === source ? source : `calc(${sum})`;
  }

  function adjusted(color: LiveColor, adjustments: Adjustments): string {
    // An inline OKLCH input folds its adjustments into its own channels.
    if (color.oklch) {
      const { lightness, chroma, hue, alpha } = color.oklch;
      const a = channel(alpha, adjustments.alpha);
      const suffix = a === '1' ? '' : ` / ${a}`;
      return `oklch(${channel(lightness, adjustments.lightness)} ${channel(chroma, adjustments.chroma)} ${channel(hue, adjustments.hue)}${suffix})`;
    }
    // Fading alone is the widely supported mix with transparent.
    const fade = fadeAmount(adjustments);
    if (fade) return `color-mix(in oklch, ${color.css} ${fade}, transparent)`;
    const channels = (['lightness', 'chroma', 'hue', 'alpha'] as const).map(
      (name) => channel(keywords[name], adjustments[name]),
    );
    const [l, c, h, alpha] = channels;
    return `oklch(from ${color.css} ${l} ${c} ${h} / ${alpha})`;
  }

  /** The percentage for an alpha-only multiply that stays within 0–1. */
  function fadeAmount(adjustments: Adjustments): string | undefined {
    const { lightness, chroma, hue, alpha } = adjustments;
    if (lightness || chroma || hue || !alpha) return undefined;
    if ((alpha.add ?? 0) !== 0 || alpha.multiply === undefined)
      return undefined;
    const multiply = alpha.multiply;
    if (typeof multiply === 'number')
      return multiply >= 0 && multiply <= 1
        ? `${number(multiply * 100)}%`
        : undefined;
    const token = referenced(multiply);
    const value = token.$value;
    if (token.$type !== 'number' || typeof value !== 'number')
      throw new Error(`${multiply} must reference a finite number token.`);
    if (value < 0 || value > 1) return undefined;
    return `calc(${alias(token)} * 100%)`;
  }

  const color = mixed();
  const adjustments = recipe.adjust;
  const adjusts =
    adjustments && Object.values(adjustments).some((value) => !!value);
  return adjustments && adjusts ? adjusted(color, adjustments) : color.css;
}
