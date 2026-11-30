import type {
  ColorValueNormalized,
  DimensionValue,
  FontFamilyValue,
  StrokeStyleValue,
  TokenNormalized,
  TypographyValueNormalized,
} from '@terrazzo/parser';
import { tokenToColor } from '@terrazzo/token-tools';
import { serialize, to } from 'colorjs.io/fn';

export interface ConversionOptions {
  /** Logical units per rem. Defaults to 16. */
  rootFontSize: number;
  /** Direction of gradient tokens in degrees. Defaults to 180 (top to bottom). */
  gradientAngle: number;
}

type NativeStyle = Record<string, string | number | string[]>;
type NativeValue = string | number | NativeStyle;

const fontVariants = new Set([
  'small-caps',
  'oldstyle-nums',
  'lining-nums',
  'tabular-nums',
  'proportional-nums',
  'common-ligatures',
  'no-common-ligatures',
  'discretionary-ligatures',
  'no-discretionary-ligatures',
  'historical-ligatures',
  'no-historical-ligatures',
  'contextual',
  'no-contextual',
]);

function dimension(
  value: DimensionValue,
  options: ConversionOptions,
  fontSize?: number,
): number {
  switch (value.unit) {
    case 'px':
      return value.value;
    case 'rem':
      return value.value * options.rootFontSize;
    case 'em': {
      if (fontSize === undefined) {
        throw new Error(
          'em dimensions require a typography fontSize (letterSpacing or lineHeight).',
        );
      }
      return value.value * fontSize;
    }
  }
}

export function color(value: ColorValueNormalized): string {
  const source = tokenToColor(value);
  const srgb = to(source, 'srgb', { inGamut: { method: 'css' } });
  return serialize(srgb, { format: 'hex', collapse: false, alpha: true });
}

function fontFamily(value: FontFamilyValue): string {
  const family = Array.isArray(value) ? value[0] : value;
  if (!family)
    throw new Error('fontFamily must contain at least one font name.');
  // Native Text accepts one font name, not a CSS fallback stack.
  return family;
}

function strokeStyle(value: StrokeStyleValue): string {
  if (value === 'solid' || value === 'dashed' || value === 'dotted')
    return value;
  throw new Error(
    'React Native borders support only solid, dashed, or dotted stroke styles.',
  );
}

function typography(
  value: TypographyValueNormalized,
  options: ConversionOptions,
): NativeStyle {
  const result: NativeStyle = {};
  const fontSize =
    value.fontSize === undefined
      ? undefined
      : dimension(value.fontSize, options);
  if (fontSize !== undefined) result.fontSize = fontSize;
  if (value.fontFamily !== undefined)
    result.fontFamily = fontFamily(value.fontFamily);
  if (value.fontWeight !== undefined) {
    // Terrazzo resolves named weights to numbers, including in composite tokens.
    if (typeof value.fontWeight !== 'number')
      throw new Error('fontWeight must resolve to a number.');
    result.fontWeight = value.fontWeight;
  }
  if (value.letterSpacing !== undefined)
    result.letterSpacing = dimension(value.letterSpacing, options, fontSize);
  if (value.lineHeight !== undefined) {
    if (typeof value.lineHeight === 'number') {
      if (fontSize === undefined)
        throw new Error('A numeric lineHeight multiplier requires fontSize.');
      result.lineHeight = value.lineHeight * fontSize;
    } else {
      result.lineHeight = dimension(value.lineHeight, options, fontSize);
    }
  }
  for (const [property, propertyValue] of Object.entries(value)) {
    if (
      [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'letterSpacing',
        'lineHeight',
      ].includes(property)
    )
      continue;
    if (propertyValue === undefined) continue;
    if (property === 'fontVariant' && typeof propertyValue === 'string') {
      const variants =
        propertyValue === 'normal' ? [] : propertyValue.split(/\s+/);
      if (!variants.every((variant) => fontVariants.has(variant)))
        throw new Error('Unsupported native fontVariant value.');
      result.fontVariant = variants;
      continue;
    }
    if (
      property === 'fontVariationSettings' &&
      typeof propertyValue === 'string'
    ) {
      result.fontVariationSettings = propertyValue;
      continue;
    }
    if (
      property === 'fontStyle' &&
      (propertyValue === 'normal' || propertyValue === 'italic')
    ) {
      result.fontStyle = propertyValue;
      continue;
    }
    if (
      property === 'textTransform' &&
      typeof propertyValue === 'string' &&
      ['none', 'capitalize', 'uppercase', 'lowercase'].includes(propertyValue)
    ) {
      result.textTransform = propertyValue;
      continue;
    }
    if (
      property === 'textDecoration' &&
      typeof propertyValue === 'string' &&
      ['none', 'underline', 'line-through', 'underline line-through'].includes(
        propertyValue,
      )
    ) {
      result.textDecorationLine = propertyValue;
      continue;
    }
    throw new Error(
      `Typography property "${property}" has no supported React Native mapping.`,
    );
  }
  return result;
}

const nativeTypes = new Set<string>([
  'number',
  'fontWeight',
  'dimension',
  'color',
  'fontFamily',
  'strokeStyle',
  'typography',
  'border',
  'shadow',
  'gradient',
]);

/** Whether a token type has a React Native style mapping. */
export function hasNativeMapping(type: string): boolean {
  return nativeTypes.has(type);
}

export function convertToken(
  token: TokenNormalized,
  options: ConversionOptions,
): NativeValue {
  try {
    switch (token.$type) {
      case 'number':
      case 'fontWeight':
        return token.$value;
      case 'dimension':
        return dimension(token.$value, options);
      case 'color':
        return color(token.$value);
      case 'fontFamily':
        return fontFamily(token.$value);
      // The parser's standalone strokeStyle type is narrower than its runtime value.
      case 'strokeStyle':
        return strokeStyle(token.$value);
      case 'typography':
        return typography(token.$value, options);
      case 'border': {
        const borderWidth = dimension(token.$value.width, options);
        if (borderWidth < 0)
          throw new Error('border width must be non-negative.');
        return {
          borderColor: color(token.$value.color),
          borderWidth,
          borderStyle: strokeStyle(token.$value.style),
        };
      }
      case 'shadow': {
        const layers = token.$value.map((shadow) => {
          const x = dimension(shadow.offsetX, options);
          const y = dimension(shadow.offsetY, options);
          const blur = dimension(shadow.blur, options);
          const spread = dimension(shadow.spread, options);
          if (blur < 0) throw new Error('shadow blur must be non-negative.');
          const shadowColor = color(shadow.color);
          const inset = shadow.inset ? 'inset ' : '';
          return `${inset}${x}px ${y}px ${blur}px ${spread}px ${shadowColor}`;
        });
        return { boxShadow: layers.length ? layers.join(', ') : 'none' };
      }
      case 'gradient': {
        if (token.$value.length < 2)
          throw new Error('A gradient requires at least two color stops.');
        const stops = token.$value.map((stop) => {
          const stopColor = color(stop.color);
          return `${stopColor} ${stop.position * 100}%`;
        });
        return {
          backgroundImage: `linear-gradient(${options.gradientAngle}deg, ${stops.join(', ')})`,
        };
      }
      default:
        throw new Error(
          `Token type "${token.$type}" has no React Native style mapping.`,
        );
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`${token.id}: ${message}`, { cause });
  }
}
