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

test('keeps incompatible built-in aliases invalid', async () => {
  const generation = generate({
    space: { $type: 'dimension', $value: { value: 16, unit: 'px' } },
    invalid: { $type: 'color', $value: '{space}' },
  });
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

test('builds inline colors from number token references', async () => {
  const colors = await generate({
    lightness: { $type: 'number', $value: 0.47 },
    chroma: { $type: 'number', $value: 0.098 },
    hue: { $type: 'number', $value: 250 },
    ratio: { $type: 'number', $value: 0.25 },
    opacity: { $type: 'number', $value: 0.3 },
    ramp: mixToken({
      colors: [
        {
          color: {
            colorSpace: 'oklch',
            components: ['{lightness}', '{chroma}', '{hue}'],
            alpha: '{opacity}',
          },
        },
      ],
    }),
    muted: mixToken({
      colors: [
        {
          color: {
            colorSpace: 'oklch',
            components: ['{lightness}', '{chroma}', '{hue}'],
          },
        },
      ],
      adjust: { chroma: { multiply: '{ratio}' } },
    }),
  });
  expect(colors.ramp?.components[0]).toBeCloseTo(0.47, 12);
  expect(colors.ramp?.components[1]).toBeCloseTo(0.098, 12);
  expect(colors.ramp?.components[2]).toBeCloseTo(250, 12);
  expect(colors.ramp?.alpha).toBeCloseTo(0.3, 12);
  expect(colors.muted?.components[1]).toBeCloseTo(0.0245, 12);
  expect(colors.muted?.alpha).toBe(1);
});

test('rejects referenced inline alpha outside the unit range', async () => {
  await expect(
    generate({
      opacity: { $type: 'number', $value: 1.5 },
      mixed: mixToken({
        colors: [
          {
            color: {
              colorSpace: 'oklch',
              components: [0.5, 0, 0],
              alpha: '{opacity}',
            },
          },
        ],
      }),
    }),
  ).rejects.toThrow('mixed: Color alpha must be between 0 and 1');
});

test('prioritizes own recipes over fallback aliases and preserves intermediate recipes', async () => {
  const colors = await generate({
    final: { $type: 'color', $value: '{semantic}' },
    semantic: { $type: 'color', $value: '{derived}' },
    derived: {
      $type: 'color',
      $value: '{base}',
      $extensions: {
        'other-tool': { preserved: true },
        'terrazzo-color-mix': {
          colors: [{ color: '{base}' }],
          adjust: { lightness: { multiply: 0.5 } },
        },
      },
    },
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.8, 0, 160] },
    },
  });
  expect(colors.derived?.components[0]).toBeCloseTo(0.4, 6);
  expect(colors.semantic).toEqual(colors.derived);
  expect(colors.final).toEqual(colors.derived);
  expect(colors.base?.components[0]).toBeCloseTo(0.8, 6);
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

test('supports inherited color types and group root recipes', async () => {
  const colors = await generate({
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.5, 0, 160] },
    },
    palette: {
      $type: 'color',
      $root: {
        $value: '{base}',
        $extensions: {
          'terrazzo-color-mix': { colors: [{ color: '{base}' }] },
        },
      },
      derived: {
        $value: '{palette}',
        $extensions: {
          'terrazzo-color-mix': {
            colors: [{ color: '{palette}' }],
            adjust: { lightness: { multiply: 0.8 } },
          },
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

test('detects cycles crossing recipes and ordinary aliases', async () => {
  const generation = generate({
    first: mixToken({ colors: [{ color: '{semantic}' }] }),
    semantic: { $type: 'color', $value: '{first}' },
  });
  await expect(generation).rejects.toThrow(
    'Circular color-mix reference: first -> semantic -> first',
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

test('validates extension recipes without disabling core color validation', async () => {
  const invalidMix = generate({
    mixed: mixToken({ colors: [] }),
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

test('rejects invalid fallback colors even when a recipe is valid', async () => {
  const generation = generate({
    mixed: {
      ...mixToken({
        colors: [{ color: { colorSpace: 'srgb', components: [1, 1, 1] } }],
      }),
      $value: { colorSpace: 'srgb', components: [2, 0, 0] },
    },
  });
  await expect(generation).rejects.toThrow(
    'Invalid range for color space srgb',
  );
});

test('rejects references to non-color inputs', async () => {
  const generation = generate({
    space: { $type: 'dimension', $value: { value: 16, unit: 'px' } },
    derived: mixToken({ colors: [{ color: '{space}' }] }),
  });
  await expect(generation).rejects.toThrow(
    '{space} must reference a color token.',
  );
});

function mixToken(value: ColorMixValue): ColorMixToken {
  return {
    $type: 'color',
    $value: { colorSpace: 'srgb', components: [1, 0, 1] },
    $extensions: { 'terrazzo-color-mix': value },
  };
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
  const originalValues = Object.values(parsed.tokens).map((token) => ({
    value: token.$value,
    extensions: token.$extensions,
  }));
  const before = JSON.stringify(originalValues);
  const result = await build(parsed.tokens, { ...parsed, config });
  const after = Object.values(parsed.tokens).map((token) => ({
    value: token.$value,
    extensions: token.$extensions,
  }));
  expect(JSON.stringify(after)).toBe(before);
  const file = result.outputFiles.find(
    (file) => file.filename === 'colors.json',
  );
  if (!file || typeof file.contents !== 'string')
    throw new Error('Expected JSON consumer output.');
  return JSON.parse(file.contents);
}

function themed(light: TokenSource, dark: TokenSource, base: TokenSource) {
  return {
    version: '2025.10',
    resolutionOrder: [
      { type: 'set', name: 'base', sources: [base] },
      {
        type: 'modifier',
        name: 'theme',
        default: 'light',
        contexts: { light: [light], dark: [dark] },
      },
    ],
  };
}

async function generateContexts(
  resolver: TokenSource,
  inputs: Record<string, string>[],
): Promise<OutputColors[]> {
  const results: OutputColors[] = [];
  const consumer: Plugin = {
    name: 'test-context-consumer',
    build({ getTransforms }) {
      for (const input of inputs) {
        const colors: OutputColors = {};
        for (const transform of getTransforms({
          format: COLOR_MIX_FORMAT,
          input,
        })) {
          if (typeof transform.value !== 'string')
            throw new Error('Expected CSS color transform.');
          colors[transform.token.id] = parseColor(transform.value);
        }
        results.push(colors);
      }
    },
  };
  const filename = new URL('https://example.com/tokens.resolver.json');
  const cwd = new URL('./', filename);
  const config = defineConfig({ plugins: [consumer, colorMix()] }, { cwd });
  const parsed = await parse(
    { src: JSON.stringify(resolver), filename },
    { config },
  );
  await build(parsed.tokens, { ...parsed, config });
  return results;
}

test('publishes computed colors for every resolver context', async () => {
  const resolver = themed(
    { foreground: { $type: 'color', $value: '{ink}' } },
    { foreground: { $type: 'color', $value: '{paper}' } },
    {
      ink: {
        $type: 'color',
        $value: { colorSpace: 'oklch', components: [0.2, 0, 0] },
      },
      paper: {
        $type: 'color',
        $value: { colorSpace: 'oklch', components: [0.9, 0, 0] },
      },
      tint: mixToken({
        colors: [{ color: '{foreground}' }],
        adjust: { alpha: { multiply: 0.5 } },
      }),
    },
  );
  const [defaults, light, dark] = await generateContexts(resolver, [
    {},
    { theme: 'light' },
    { theme: 'dark' },
  ]);
  expect(defaults?.tint?.components[0]).toBeCloseTo(0.2, 12);
  expect(light?.tint?.components[0]).toBeCloseTo(0.2, 12);
  expect(dark?.tint?.components[0]).toBeCloseTo(0.9, 12);
  expect(dark?.tint?.alpha).toBe(0.5);
});

test('fails the build for a recipe that is invalid only in another context', async () => {
  const resolver = themed(
    { weight: { $type: 'number', $value: 1 } },
    { weight: { $type: 'number', $value: 0 } },
    {
      mixed: mixToken({
        colors: [
          {
            color: { colorSpace: 'oklch', components: [0.5, 0, 0] },
            weight: '{weight}',
          },
        ],
      }),
    },
  );
  await expect(generateContexts(resolver, [{}])).rejects.toThrow(
    'mixed: Color weights must have a positive total.',
  );
});

test('uses a recipe that a context overrides', async () => {
  const hue = (value: number) =>
    mixToken({
      colors: [
        { color: { colorSpace: 'oklch', components: [0.5, 0.1, value] } },
      ],
    });
  const [light, dark] = await generateContexts(
    themed({ accent: hue(20) }, { accent: hue(200) }, {}),
    [{ theme: 'light' }, { theme: 'dark' }],
  );
  expect(light?.accent?.components[2]).toBeCloseTo(20, 9);
  expect(dark?.accent?.components[2]).toBeCloseTo(200, 9);
});
