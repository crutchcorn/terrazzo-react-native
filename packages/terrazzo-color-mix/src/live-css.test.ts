import { build, defineConfig, parse } from '@terrazzo/parser';
import css, { type CSSPluginOptions } from '@terrazzo/plugin-css';
import { expect, test } from 'vitest';
import {
  type ColorMixInput,
  type ColorMixToken,
  type ColorMixValue,
} from './index.js';
import { liveColorMixCSS } from './css.js';

type TokenSource = Record<string, unknown>;

function mix(recipe: ColorMixValue): ColorMixToken {
  return {
    $type: 'color',
    $value: { colorSpace: 'srgb', components: [1, 0, 1] },
    $extensions: { 'terrazzo-color-mix': recipe },
  };
}

function declarations(contents: string, name: string): string[] {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^\\s*${escaped}: (.+);$`, 'gm');
  return [...contents.matchAll(pattern)].map((match) => match[1] ?? '');
}

function declaration(contents: string, name: string): string {
  const value = declarations(contents, name)[0];
  if (!value) throw new Error(`Missing CSS declaration ${name}.`);
  return value;
}

async function generate(
  source: TokenSource,
  options: CSSPluginOptions = {},
  filename = new URL('https://example.com/tokens.json'),
): Promise<string> {
  const config = defineConfig(
    { plugins: [css({ transform: liveColorMixCSS, ...options })] },
    { cwd: new URL('./', filename) },
  );
  const parsed = await parse(
    { src: JSON.stringify(source), filename },
    { config },
  );
  const result = await build(parsed.tokens, { ...parsed, config });
  const file = result.outputFiles.find((file) => file.filename === 'index.css');
  if (!file || typeof file.contents !== 'string')
    throw new Error('Expected generated CSS.');
  return file.contents;
}

const scales = {
  lightness: {
    $type: 'number',
    40: { $value: 0.47 },
    80: { $value: 0.83 },
  },
  chroma: {
    $type: 'number',
    40: { $value: 0.098 },
    80: { $value: 0.115 },
    ratio: { $value: 0.28 },
  },
  hue: { $type: 'number', brand: { $value: 250 } },
  opacity: { $type: 'number', 30: { $value: 0.3 }, 140: { $value: 1.4 } },
};

function step(lightness: string, chroma: string): ColorMixInput {
  return {
    colorSpace: 'oklch',
    components: [
      `{lightness.${lightness}}`,
      `{chroma.${chroma}}`,
      '{hue.brand}',
    ],
  };
}

test('writes scale-built ramps and washes as expressions over their inputs', async () => {
  const contents = await generate(
    {
      ...scales,
      brand: {
        40: mix({ colors: [{ color: step('40', '40') }] }),
        80: mix({ colors: [{ color: step('80', '80') }] }),
      },
      base: {
        40: mix({
          colors: [{ color: step('40', '40') }],
          adjust: { chroma: { multiply: '{chroma.ratio}' } },
        }),
      },
      surface: mix({
        colors: [{ color: '{brand.80}' }],
        adjust: { alpha: { multiply: '{opacity.30}' } },
      }),
    },
    { variableName: (token) => `cf-${token.id.replaceAll('.', '-')}` },
  );
  expect(declaration(contents, '--cf-brand-40')).toBe(
    'oklch(var(--cf-lightness-40) var(--cf-chroma-40) var(--cf-hue-brand))',
  );
  expect(declaration(contents, '--cf-base-40')).toBe(
    'oklch(var(--cf-lightness-40) calc(var(--cf-chroma-40) * var(--cf-chroma-ratio)) var(--cf-hue-brand))',
  );
  expect(declaration(contents, '--cf-surface')).toBe(
    'color-mix(in oklch, var(--cf-brand-80) calc(var(--cf-opacity-30) * 100%), transparent)',
  );
  // The inputs are ordinary CSS output, so overriding one recomputes the rest.
  expect(declaration(contents, '--cf-hue-brand')).toBe('250');
});

test('normalizes mix weights and writes CSS hue interpolation methods', async () => {
  const contents = await generate({
    ...scales,
    a: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [1, 0, 0] },
    },
    b: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0, 0, 1] },
    },
    weight: { $type: 'number', $value: 2 },
    literal: mix({
      colors: [
        { color: '{a}', weight: 1 },
        { color: '{b}', weight: 2 },
      ],
    }),
    referenced: mix({
      colors: [{ color: '{a}', weight: '{weight}' }, { color: '{b}' }],
    }),
    longer: mix({
      colors: [{ color: '{a}' }, { color: '{b}' }],
      hue: 'longer',
    }),
    srgb: mix({
      colorSpace: 'srgb',
      colors: [
        { color: '{a}' },
        {
          color: {
            colorSpace: 'display-p3',
            components: [0, 1, 0],
            alpha: 0.5,
          },
        },
      ],
    }),
  });
  expect(declaration(contents, '--literal')).toBe(
    'color-mix(in oklch, var(--a) 33.33333333%, var(--b) 66.66666667%)',
  );
  expect(declaration(contents, '--referenced')).toBe(
    'color-mix(in oklch, var(--a) calc(var(--weight) / (var(--weight) + 1) * 100%), var(--b) calc(1 / (var(--weight) + 1) * 100%))',
  );
  expect(declaration(contents, '--longer')).toBe(
    'color-mix(in oklch longer hue, var(--a) 50%, var(--b) 50%)',
  );
  expect(declaration(contents, '--srgb')).toBe(
    'color-mix(in srgb, var(--a) 50%, color(display-p3 0 1 0 / 0.5) 50%)',
  );
});

test('writes adjustments as relative OKLCH colors, folding literal inline inputs', async () => {
  const contents = await generate({
    ...scales,
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.5, 0.1, 250] },
    },
    shifted: mix({
      colors: [{ color: '{base}' }],
      adjust: {
        lightness: { multiply: 0.8, add: -0.1 },
        chroma: { multiply: 0, add: 0.05 },
        hue: { add: 40 },
      },
    }),
    // An alpha factor that may exceed 1 cannot be a percentage of a mix.
    brightened: mix({
      colors: [{ color: '{base}' }],
      adjust: { alpha: { multiply: '{opacity.140}' } },
    }),
    folded: mix({
      colors: [
        {
          color: {
            colorSpace: 'oklch',
            components: [0.6, 0.1, 30],
            alpha: '{opacity.30}',
          },
        },
      ],
      adjust: { hue: { add: 20 }, alpha: { multiply: 2 } },
    }),
    unchanged: mix({ colors: [{ color: '{base}' }] }),
  });
  expect(declaration(contents, '--shifted')).toBe(
    'oklch(from var(--base) calc(l * 0.8 - 0.1) 0.05 calc(h + 40) / alpha)',
  );
  expect(declaration(contents, '--brightened')).toBe(
    'oklch(from var(--base) l c h / calc(alpha * var(--opacity-140)))',
  );
  expect(declaration(contents, '--folded')).toBe(
    'oklch(0.6 0.1 50 / calc(var(--opacity-30) * 2))',
  );
  expect(declaration(contents, '--unchanged')).toBe('var(--base)');
});

test('leaves ordinary tokens, aliases, and composites to the CSS plugin', async () => {
  const contents = await generate({
    base: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0, 0, 0] },
    },
    faded: mix({
      colors: [{ color: '{base}' }],
      adjust: { alpha: { multiply: 0.5 } },
    }),
    semantic: { $type: 'color', $value: '{faded}' },
    border: {
      $type: 'border',
      $value: {
        color: '{semantic}',
        width: { value: 1, unit: 'px' },
        style: 'solid',
      },
    },
  });
  expect(declaration(contents, '--base')).toBe('rgb(0% 0% 0%)');
  expect(declaration(contents, '--faded')).toBe(
    'color-mix(in oklch, var(--base) 50%, transparent)',
  );
  expect(declaration(contents, '--semantic')).toBe('var(--faded)');
  expect(declaration(contents, '--border')).toBe('1px solid var(--semantic)');
});

test('emits the same expression for every resolver context', async () => {
  const resolver = {
    version: '2025.10',
    resolutionOrder: [
      {
        type: 'set',
        name: 'base',
        sources: [
          {
            ink: {
              $type: 'color',
              $value: { colorSpace: 'srgb', components: [0, 0, 0] },
            },
            paper: {
              $type: 'color',
              $value: { colorSpace: 'srgb', components: [1, 1, 1] },
            },
            tint: mix({
              colors: [{ color: '{foreground}' }],
              adjust: { alpha: { multiply: 0.5 } },
            }),
          },
        ],
      },
      {
        type: 'modifier',
        name: 'theme',
        default: 'light',
        contexts: {
          light: [{ foreground: { $type: 'color', $value: '{ink}' } }],
          dark: [{ foreground: { $type: 'color', $value: '{paper}' } }],
        },
      },
    ],
  };
  const contents = await generate(
    resolver,
    {
      permutations: [
        { input: { theme: 'light' }, prepare: (css) => `:root {\n${css}\n}` },
        { input: { theme: 'dark' }, prepare: (css) => `.dark {\n${css}\n}` },
      ],
    },
    new URL('https://example.com/tokens.resolver.json'),
  );
  expect(declarations(contents, '--tint')).toEqual([
    'color-mix(in oklch, var(--foreground) 50%, transparent)',
    'color-mix(in oklch, var(--foreground) 50%, transparent)',
  ]);
  expect(declarations(contents, '--foreground')).toEqual([
    'var(--ink)',
    'var(--paper)',
  ]);
});

test('rejects recipes that CSS cannot express, with the token ID', async () => {
  const red: ColorMixInput = { colorSpace: 'srgb', components: [1, 0, 0] };
  const blue: ColorMixInput = { colorSpace: 'srgb', components: [0, 0, 1] };
  await expect(
    generate({
      raw: mix({ colors: [{ color: red }, { color: blue }], hue: 'raw' }),
    }),
  ).rejects.toThrow('raw: CSS has no raw hue interpolation method.');
  await expect(
    generate({
      okhsv: mix({
        colors: [{ color: { colorSpace: 'okhsv', components: [0, 0, 0] } }],
      }),
    }),
  ).rejects.toThrow('okhsv: okhsv has no CSS color syntax.');
  await expect(
    generate({ missing: mix({ colors: [{ color: '{nowhere}' }] }) }),
  ).rejects.toThrow('missing: Unknown token reference: {nowhere}');
  await expect(
    generate({
      ink: { $type: 'color', $value: red },
      operand: mix({
        colors: [{ color: red }],
        adjust: { lightness: { add: '{ink}' } },
      }),
    }),
  ).rejects.toThrow('operand: {ink} must reference a finite number token.');
});
