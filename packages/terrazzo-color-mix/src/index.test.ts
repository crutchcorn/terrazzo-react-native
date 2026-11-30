import {
  build,
  defineConfig,
  parse,
  type ColorValueNormalized,
  type Plugin,
} from '@terrazzo/parser';
import { parseColor, tokenToColor } from '@terrazzo/token-tools';
import { to } from 'colorjs.io/fn';
import { expect, test } from 'vitest';
import colorMix, {
  COLOR_MIX_FORMAT,
  type ColorMixToken,
  type ColorMixValue,
} from './index.js';

type TokenSource = Record<string, unknown>;
type OutputColors = Record<string, ColorValueNormalized>;

test('normalizes very large finite weights without overflow', async () => {
  const colors = await generate({
    mixed: mixToken({
      colors: [
        {
          color: { colorSpace: 'oklch', components: [0.8, 0, 160] },
          weight: 1e308,
        },
        {
          color: { colorSpace: 'oklch', components: [0.2, 0, 160] },
          weight: 1e308,
        },
      ],
    }),
  });
  expect(colors.mixed?.components[0]).toBeCloseTo(0.5, 12);
});

test('preserves out-of-gamut coordinates when interpolating in sRGB', async () => {
  const colors = await generate({
    mixed: mixToken({
      colorSpace: 'srgb',
      colors: [
        { color: { colorSpace: 'display-p3', components: [0, 1, 0] } },
        { color: { colorSpace: 'srgb', components: [1, 0, 0] } },
      ],
    }),
  });
  const result = colors.mixed;
  if (!result) throw new Error('Expected mixed output.');
  const source = tokenToColor(result);
  const srgb = to(source, 'srgb');
  expect(srgb.coords[2]).toBeLessThan(0);
});

test('requires registered type compatibility for mixes used in color fields', async () => {
  const producer = colorMix();
  producer.tokenTypes = {};
  const generation = generate(
    {
      mixed: mixToken({
        colors: [{ color: { colorSpace: 'srgb', components: [1, 0, 0] } }],
      }),
      border: {
        $type: 'border',
        $value: {
          color: '{mixed}',
          width: { value: 1, unit: 'px' },
          style: 'solid',
        },
      },
    },
    [producer],
  );
  await expect(generation).rejects.toThrow(
    'Cannot alias to $type "color-mix" from $type "color"',
  );
});

test('keeps incompatible built-in aliases invalid even if a plugin attempts to widen them', async () => {
  const producer = colorMix();
  producer.tokenTypes = { ...producer.tokenTypes, dimension: 'color' };
  const generation = generate(
    {
      space: { $type: 'dimension', $value: { value: 16, unit: 'px' } },
      invalid: { $type: 'color', $value: '{space}' },
    },
    [producer],
  );
  await expect(generation).rejects.toThrow(
    'Cannot alias to $type "dimension" from $type "color"',
  );
});

test('publishes normalized OKLCH mixes for a consumer independent of React Native', async () => {
  const colors = await generate({
    mixed: mixToken({
      colors: [
        { color: { colorSpace: 'srgb', components: [1, 1, 1] } },
        { color: { colorSpace: 'srgb', components: [0, 0, 0] } },
      ],
    }),
  });
  expect(colors.mixed?.components[0]).toBeCloseTo(0.5, 6);
  expect(colors.mixed?.alpha).toBe(1);
});

test('resolves forward mix references, aliases, and number operands', async () => {
  const colors = await generate({
    darker: mixToken({
      colors: [{ color: '{semantic}' }],
      adjust: { lightness: { multiply: '{factor}' }, alpha: { multiply: 0.5 } },
    }),
    lighter: mixToken({
      colors: [{ color: '{darker}' }],
      adjust: { lightness: { add: 0.1 } },
    }),
    semantic: { $type: 'color', $value: '{base}' },
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.5, 0, 160], alpha: 0.5 },
    },
    factor: { $type: 'number', $value: 0.8 },
  });
  expect(colors.darker?.components[0]).toBeCloseTo(0.4, 6);
  expect(colors.darker?.alpha).toBe(0.25);
  expect(colors.lighter?.components[0]).toBeCloseTo(0.5, 6);
});

test('normalizes relative weights and mixes alpha', async () => {
  const colors = await generate({
    mixed: mixToken({
      colorSpace: 'srgb',
      colors: [
        { color: { colorSpace: 'srgb', components: [1, 0, 0] }, weight: 2 },
        {
          color: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0 },
          weight: 2,
        },
      ],
    }),
  });
  expect(colors.mixed?.alpha).toBe(0.5);
});

test('supports inherited mix types and group root references', async () => {
  const colors = await generate({
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.5, 0, 160] },
    },
    palette: {
      $type: 'color-mix',
      $root: { $value: { colors: [{ color: '{base}' }] } },
      derived: {
        $value: {
          colors: [{ color: '{palette}' }],
          adjust: { lightness: { multiply: 0.8 } },
        },
      },
    },
  });
  expect(colors['palette.derived']?.components[0]).toBeCloseTo(0.4, 6);
});

test('reports unknown references with the mix token ID', async () => {
  const generation = generate({
    derived: mixToken({ colors: [{ color: '{missing}' }] }),
  });
  await expect(generation).rejects.toThrow(
    'derived: Unknown token reference: {missing}',
  );
});

test('rejects cycles between normalized mixes', async () => {
  const generation = generate({
    first: mixToken({ colors: [{ color: '{second}' }] }),
    second: mixToken({ colors: [{ color: '{first}' }] }),
  });
  await expect(generation).rejects.toThrow(
    'Circular color-mix reference: first -> second -> first',
  );
});

test('rejects zero and negative weight totals', async () => {
  const zero = generate({
    mixed: mixToken({
      colors: [
        { color: { colorSpace: 'srgb', components: [1, 0, 0] }, weight: 0 },
      ],
    }),
  });
  await expect(zero).rejects.toThrow('positive total');
  const negative = generate({
    mixed: mixToken({
      colors: [
        { color: { colorSpace: 'srgb', components: [1, 0, 0] }, weight: -1 },
      ],
    }),
  });
  await expect(negative).rejects.toThrow('non-negative');
});

test('validates custom token shape without disabling core validation', async () => {
  const invalidMix = generate({
    mixed: { $type: 'color-mix', $value: { colors: [] } },
  });
  await expect(invalidMix).rejects.toThrow('mixed:');
  const invalidColor = generate({
    base: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [2, 0, 0] },
    },
  });
  await expect(invalidColor).rejects.toThrow(
    'Invalid range for color space srgb',
  );
});

test('rejects references to non-color inputs', async () => {
  const generation = generate({
    space: { $type: 'dimension', $value: { value: 16, unit: 'px' } },
    derived: mixToken({ colors: [{ color: '{space}' }] }),
  });
  await expect(generation).rejects.toThrow(
    '{space} must reference a color or color-mix token.',
  );
});

function mixToken(value: ColorMixValue): ColorMixToken {
  return { $type: 'color-mix', $value: value };
}

async function generate(
  source: TokenSource,
  plugins: Plugin[] = [colorMix()],
): Promise<OutputColors> {
  // A format consumer independent of React Native exercises the public protocol.
  const consumer: Plugin = {
    name: 'test-json-consumer',
    build({ getTransforms, outputFile }) {
      const colors: OutputColors = {};
      const transforms = getTransforms({ format: COLOR_MIX_FORMAT, input: {} });
      for (const transform of transforms) {
        if (typeof transform.value !== 'string')
          throw new Error('Expected CSS color transform.');
        colors[transform.token.id] = parseColor(transform.value);
      }
      const contents = JSON.stringify(colors);
      outputFile('colors.json', contents);
    },
  };
  const filename = new URL('https://example.com/tokens.json');
  const cwd = new URL('./', filename);
  const config = defineConfig({ plugins: [consumer, ...plugins] }, { cwd });
  const src = JSON.stringify(source);
  const parsed = await parse({ src, filename }, { config });
  const originalValues = Object.values(parsed.tokens).map(
    (token) => token.$value,
  );
  const before = JSON.stringify(originalValues);
  const result = await build(parsed.tokens, { ...parsed, config });
  const after = Object.values(parsed.tokens).map((token) => token.$value);
  expect(JSON.stringify(after)).toBe(before);
  const file = result.outputFiles.find(
    (file) => file.filename === 'colors.json',
  );
  if (!file || typeof file.contents !== 'string')
    throw new Error('Expected JSON consumer output.');
  return JSON.parse(file.contents);
}
