import { describe, expect, it } from 'vitest';
import Color from 'colorjs.io';
import { interpolateUnclipped, type UnclippedColor } from './interpolate.js';

const red: UnclippedColor = { space: 'srgb', coords: [1, 0, 0], alpha: 1 };
const blue: UnclippedColor = { space: 'srgb', coords: [0, 0, 1], alpha: 1 };

describe('unclipped interpolation', () => {
  it('retains negative wide-gamut coordinates instead of convenience mix gamut mapping', () => {
    const p3Green: UnclippedColor = {
      space: 'p3',
      coords: [0, 1, 0],
      alpha: 1,
    };
    const result = interpolateUnclipped(p3Green, red, {
      space: 'srgb',
      amount: 0.5,
    });
    const converted = Color.Space.get('p3').to('srgb', [0, 1, 0]);
    expect(result.coords[2]).toBeLessThan(0);
    expect(result.coords[2]).toBeCloseTo(converted[2]! / 2, 12);
    expect(result.coords[0]).toBeCloseTo((converted[0]! + 1) / 2, 12);
    const clipped = Color.mix(
      new Color('p3', [0, 1, 0]),
      new Color('srgb', [1, 0, 0]),
      0.5,
      { space: 'srgb', premultiplied: true },
    );
    expect(clipped.coords[2]).toBeGreaterThan(0);
  });
  it('premultiplies alpha so fully transparent red cannot tint blue in rectangular space', () => {
    const transparent = { ...red, alpha: 0 };
    const result = interpolateUnclipped(transparent, blue, {
      space: 'srgb',
      amount: 0.5,
    });
    expect(result).toEqual({ space: 'srgb', coords: [0, 0, 1], alpha: 0.5 });
  });
  it('interpolates partially transparent rectangular components with the expected coverage', () => {
    const translucent = { ...red, alpha: 0.5 };
    const result = interpolateUnclipped(translucent, blue, {
      space: 'srgb',
      amount: 0.5,
    });
    expect(result.alpha).toBe(0.75);
    expect(result.coords[0]).toBeCloseTo(1 / 3, 12);
    expect(result.coords[2]).toBeCloseTo(2 / 3, 12);
  });
  it('keeps fully transparent output finite', () => {
    const result = interpolateUnclipped(
      { ...red, alpha: 0 },
      { ...blue, alpha: 0 },
      { space: 'srgb', amount: 0.5 },
    );
    expect(result).toEqual({ space: 'srgb', coords: [0, 0, 0], alpha: 0 });
  });
  it('returns exact endpoints even when the longer hue arc would make an extra turn', () => {
    const first: UnclippedColor = {
      space: 'oklch',
      coords: [0.7, 0.4, 370],
      alpha: 0.7,
    };
    const second: UnclippedColor = {
      space: 'oklch',
      coords: [0.6, 0.2, 10],
      alpha: 0.4,
    };
    expect(
      interpolateUnclipped(first, second, {
        space: 'oklch',
        amount: 0,
        hue: 'longer',
      }),
    ).toEqual(first);
    expect(
      interpolateUnclipped(first, second, {
        space: 'oklch',
        amount: 1,
        hue: 'longer',
      }),
    ).toEqual(second);
  });
  it.each([
    ['shorter', 360],
    ['longer', 180],
    ['increasing', 360],
    ['decreasing', 180],
    ['raw', 180],
  ] as const)(
    'interpolates the %s arc across the 350°/10° boundary',
    (hue, expected) => {
      const first: UnclippedColor = {
        space: 'oklch',
        coords: [0.6, 0.2, 350],
        alpha: 0.2,
      };
      const second: UnclippedColor = {
        space: 'oklch',
        coords: [0.8, 0.4, 10],
        alpha: 0.8,
      };
      const result = interpolateUnclipped(first, second, {
        space: 'oklch',
        amount: 0.5,
        hue,
      });
      expect(result.coords[2]).toBe(expected);
      expect(result.coords[0]).toBeCloseTo(0.76, 12);
      expect(result.coords[1]).toBeCloseTo(0.36, 12);
      expect(result.alpha).toBe(0.5);
    },
  );
  it('carries a missing hue from the other endpoint', () => {
    const first: UnclippedColor = {
      space: 'oklch',
      coords: [0.5, 0, null],
      alpha: 1,
    };
    const second: UnclippedColor = {
      space: 'oklch',
      coords: [0.7, 0.2, 100],
      alpha: 1,
    };
    expect(
      interpolateUnclipped(first, second, { space: 'oklch', amount: 0.5 })
        .coords[2],
    ).toBe(100);
  });
  it('does not mutate either input', () => {
    const first = Object.freeze({
      space: 'srgb',
      coords: Object.freeze([1, 0, 0] as const),
      alpha: 1,
    });
    const second = Object.freeze({
      space: 'srgb',
      coords: Object.freeze([0, 0, 1] as const),
      alpha: 1,
    });
    expect(() =>
      interpolateUnclipped(first, second, { space: 'oklch', amount: 0.5 }),
    ).not.toThrow();
    expect(first.coords).toEqual([1, 0, 0]);
    expect(second.coords).toEqual([0, 0, 1]);
  });
});
