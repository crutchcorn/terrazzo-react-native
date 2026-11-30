import Color from 'colorjs.io';

export type Coordinates = [number | null, number | null, number | null];
export interface UnclippedColor {
  space: string;
  coords: Readonly<Coordinates>;
  alpha: number;
}
type HueInterpolation =
  'raw' | 'shorter' | 'longer' | 'increasing' | 'decreasing';
export interface InterpolationOptions {
  space: string;
  amount: number;
  hue?: HueInterpolation;
}

function convert(input: UnclippedColor, target: string): UnclippedColor {
  const sourceSpace = Color.Space.get(input.space);
  const coords = sourceSpace.to(target, [...input.coords]);
  return { space: target, coords, alpha: input.alpha };
}

type HuePair = [number, number];

function huePair(
  first: number,
  second: number,
  method: HueInterpolation,
): HuePair {
  if (method === 'raw') return [first, second];
  let a = ((first % 360) + 360) % 360;
  let b = ((second % 360) + 360) % 360;
  const difference = b - a;
  if (method === 'shorter') {
    if (difference > 180) a += 360;
    else if (difference < -180) b += 360;
  } else if (method === 'longer') {
    if (difference > 0 && difference < 180) a += 360;
    else if (difference <= 0 && difference > -180) b += 360;
  } else if (method === 'increasing' && difference < 0) b += 360;
  else if (method === 'decreasing' && difference > 0) a += 360;
  return [a, b];
}

/** Interpolate coordinates without Color.js mix/range's implicit input gamut mapping. */
export function interpolateUnclipped(
  first: UnclippedColor,
  second: UnclippedColor,
  options: InterpolationOptions,
): UnclippedColor {
  const { space, amount: t, hue = 'shorter' } = options;
  if (!Number.isFinite(t) || t < 0 || t > 1)
    throw new Error('Interpolation amount must be between 0 and 1');
  const a = convert(first, space);
  const b = convert(second, space);
  if (t === 0) return a;
  if (t === 1) return b;
  const alpha = a.alpha * (1 - t) + b.alpha * t;
  const target = Color.Space.get(space);
  const hueIndex = Object.values(target.coords).findIndex(
    (coordinate) => coordinate.type === 'angle',
  );
  const coords: Coordinates = [null, null, null];
  for (const index of [0, 1, 2] as const) {
    let start = a.coords[index];
    let end = b.coords[index];
    if (start === null) {
      if (end === null) continue;
      start = end;
    }
    if (end === null) end = start;
    if (index === hueIndex) {
      [start, end] = huePair(start, end, hue);
      // CSS polar interpolation never premultiplies hue by alpha.
      coords[index] = start * (1 - t) + end * t;
    } else {
      const premultiplied = start * a.alpha * (1 - t) + end * b.alpha * t;
      coords[index] = alpha === 0 ? premultiplied : premultiplied / alpha;
    }
  }
  for (const coordinate of coords) {
    if (coordinate !== null && !Number.isFinite(coordinate))
      throw new Error('Interpolation produced a nonfinite coordinate');
  }
  if (!Number.isFinite(alpha))
    throw new Error('Interpolation produced nonfinite alpha');
  return { space, coords, alpha };
}
