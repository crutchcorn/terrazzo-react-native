import { build, defineConfig, parse, type Plugin } from '@terrazzo/parser';
import css, { type CSSPluginOptions } from '@terrazzo/plugin-css';
import { parseColor } from '@terrazzo/token-tools';
import { expect, test } from 'vitest';
import colorMix, { type ColorMixToken, type ColorMixValue } from './index.js';
import colorMixCSS from './css.js';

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
  const values = declarations(contents, name);
  const value = values[0];
  if (!value) throw new Error(`Missing CSS declaration ${name}.`);
  return value;
}

async function generate(
  source: TokenSource,
  options: CSSPluginOptions = {},
  plugins: Plugin[] = [colorMix()],
  filename = new URL('https://example.com/tokens.json'),
): Promise<string> {
  const config = defineConfig(
    {
      plugins: [css({ transform: colorMixCSS, ...options }), ...plugins],
    },
    { cwd: new URL('./', filename) },
  );
  const src = JSON.stringify(source);
  const parsed = await parse({ src, filename }, { config });
  const before = JSON.stringify(parsed.tokens);
  const result = await build(parsed.tokens, { ...parsed, config });
  expect(JSON.stringify(parsed.tokens)).toBe(before);
  const file = result.outputFiles.find((file) => file.filename === 'index.css');
  if (!file || typeof file.contents !== 'string')
    throw new Error('Expected generated CSS.');
  return file.contents;
}

test('generates computed OKLCH colors with the real CSS plugin', async () => {
  const contents = await generate({
    mixed: mix({
      colors: [
        { color: { colorSpace: 'oklch', components: [0.8, 0, 160] } },
        { color: { colorSpace: 'oklch', components: [0.2, 0, 160] } },
      ],
    }),
  });
  const value = parseColor(declaration(contents, '--mixed'));
  expect(value.colorSpace).toBe('oklch');
  expect(value.components[0]).toBeCloseTo(0.5, 6);
  expect(value.alpha).toBe(1);
});

test('resolves forward mix references and number operands before CSS serialization', async () => {
  const contents = await generate({
    lighter: mix({
      colors: [{ color: '{darker}' }],
      adjust: { lightness: { add: 0.1 } },
    }),
    darker: mix({
      colors: [{ color: '{base}' }],
      adjust: { lightness: { multiply: '{factor}' } },
    }),
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.5, 0, 160] },
    },
    factor: { $type: 'number', $value: 0.8 },
  });
  expect(
    parseColor(declaration(contents, '--darker')).components[0],
  ).toBeCloseTo(0.4, 6);
  expect(
    parseColor(declaration(contents, '--lighter')).components[0],
  ).toBeCloseTo(0.5, 6);
});

test('a recipe overrides its fallback alias while ordinary aliases remain CSS variables', async () => {
  const contents = await generate({
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.8, 0, 160] },
    },
    derived: {
      ...mix({
        colors: [{ color: '{base}' }],
        adjust: { lightness: { multiply: 0.5 } },
      }),
      $value: '{base}',
    },
    semantic: { $type: 'color', $value: '{derived}' },
    component: { $type: 'color', $value: '{semantic}' },
  });
  expect(
    parseColor(declaration(contents, '--derived')).components[0],
  ).toBeCloseTo(0.4, 6);
  expect(declaration(contents, '--semantic')).toBe('var(--derived)');
  expect(declaration(contents, '--component')).toBe('var(--semantic)');
});

test('borders, layered shadows, gradients, and their aliases refer to computed variables', async () => {
  const contents = await generate({
    mixed: mix({
      colors: [
        {
          color: { colorSpace: 'oklch', components: [0.5, 0, 160], alpha: 0.5 },
        },
      ],
    }),
    semantic: { $type: 'color', $value: '{mixed}' },
    border: {
      $type: 'border',
      $value: {
        color: '{semantic}',
        width: { value: 1, unit: 'px' },
        style: 'solid',
      },
    },
    borderAlias: { $type: 'border', $value: '{border}' },
    shadow: {
      $type: 'shadow',
      $value: [
        {
          color: '{mixed}',
          offsetX: { value: 0, unit: 'px' },
          offsetY: { value: 2, unit: 'px' },
          blur: { value: 4, unit: 'px' },
          spread: { value: 0, unit: 'px' },
        },
        {
          color: '{semantic}',
          offsetX: { value: 0, unit: 'px' },
          offsetY: { value: 1, unit: 'px' },
          blur: { value: 2, unit: 'px' },
          spread: { value: 0, unit: 'px' },
          inset: true,
        },
      ],
    },
    shadowAlias: { $type: 'shadow', $value: '{shadow}' },
    gradient: {
      $type: 'gradient',
      $value: [
        { color: '{mixed}', position: 0 },
        { color: '{semantic}', position: 1 },
      ],
    },
    gradientAlias: { $type: 'gradient', $value: '{gradient}' },
  });
  expect(parseColor(declaration(contents, '--mixed')).alpha).toBe(0.5);
  expect(declaration(contents, '--border')).toBe('1px solid var(--semantic)');
  expect(declaration(contents, '--border-alias')).toBe('var(--border)');
  expect(declaration(contents, '--shadow')).toContain('var(--mixed)');
  expect(declaration(contents, '--shadow')).toContain('inset');
  expect(declaration(contents, '--shadow')).toContain('var(--semantic)');
  expect(declaration(contents, '--shadow-alias')).toBe('var(--shadow)');
  expect(declaration(contents, '--gradient')).toContain('var(--mixed)');
  expect(declaration(contents, '--gradient')).toContain('var(--semantic)');
  expect(declaration(contents, '--gradient-alias')).toBe('var(--gradient)');
});

test('preserves custom variable names, selectors, and unrelated CSS transforms', async () => {
  const contents = await generate(
    {
      mixed: mix({
        colors: [{ color: { colorSpace: 'oklch', components: [0.5, 0, 160] } }],
      }),
      alias: { $type: 'color', $value: '{mixed}' },
      space: { $type: 'dimension', $value: { value: 8, unit: 'px' } },
    },
    {
      baseSelector: '.theme',
      variableName: (token) => `ui-${token.id}`,
      transform(token, options) {
        return (
          colorMixCSS(token, options) ??
          (token.id === 'space' ? '2rem' : undefined)
        );
      },
    },
  );
  expect(contents).toContain('.theme {');
  expect(
    parseColor(declaration(contents, '--ui-mixed')).components[0],
  ).toBeCloseTo(0.5, 6);
  expect(declaration(contents, '--ui-alias')).toBe('var(--ui-mixed)');
  expect(declaration(contents, '--ui-space')).toBe('2rem');
});

test('honors legacy hex output and alpha', async () => {
  const contents = await generate(
    {
      mixed: mix({
        colors: [
          {
            color: {
              colorSpace: 'oklch',
              components: [0.5, 0, 160],
              alpha: 0.5,
            },
          },
        ],
      }),
    },
    { legacyHex: true },
  );
  expect(declaration(contents, '--mixed')).toBe('#63636380');
});

test('preserves the CSS plugin gamut fallbacks for computed wide-gamut colors', async () => {
  const contents = await generate({
    mixed: mix({
      colors: [
        { color: { colorSpace: 'oklch', components: [0.7, 0.01, 160] } },
      ],
      adjust: { chroma: { multiply: 30 } },
    }),
    expected: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.7, 0.3, 160] },
    },
  });
  const values = declarations(contents, '--mixed');
  expect(values.length).toBeGreaterThan(1);
  expect(values).toEqual(declarations(contents, '--expected'));
});

test('uses fallback colors when the CSS transform is not registered', async () => {
  const contents = await generate(
    {
      mixed: mix({
        colors: [{ color: { colorSpace: 'oklch', components: [0.5, 0, 160] } }],
      }),
    },
    { transform: () => undefined },
  );
  const value = parseColor(declaration(contents, '--mixed'));
  expect(value.colorSpace).toBe('srgb');
  expect(value.components).toEqual([1, 0, 1]);
});

test('can evaluate CSS recipes without registering the shared producer', async () => {
  const contents = await generate(
    {
      mixed: mix({
        colors: [{ color: { colorSpace: 'oklch', components: [0.5, 0, 160] } }],
      }),
    },
    {},
    [],
  );
  expect(
    parseColor(declaration(contents, '--mixed')).components[0],
  ).toBeCloseTo(0.5, 6);
});

test('reports invalid recipe references through the CSS transform', async () => {
  await expect(
    generate(
      {
        mixed: mix({ colors: [{ color: '{missing}' }] }),
      },
      {},
      [],
    ),
  ).rejects.toThrow('mixed: Unknown token reference: {missing}');
});

test('evaluates recipes separately in each resolver permutation', async () => {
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
              $value: { colorSpace: 'oklch', components: [0.2, 0, 0] },
            },
            paper: {
              $type: 'color',
              $value: { colorSpace: 'oklch', components: [0.9, 0, 0] },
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
    [colorMix()],
    new URL('https://example.com/tokens.resolver.json'),
  );
  const [light, dark] = declarations(contents, '--tint').map(parseColor);
  expect(light?.components[0]).toBeCloseTo(0.2, 6);
  expect(dark?.components[0]).toBeCloseTo(0.9, 6);
  expect(light?.alpha).toBe(0.5);
  expect(dark?.alpha).toBe(0.5);
});

test('rejects alternate legacy modes instead of using the default mix for every mode', async () => {
  await expect(
    generate({
      base: {
        $type: 'color',
        $value: { colorSpace: 'srgb', components: [1, 1, 1] },
        $extensions: {
          mode: { dark: { colorSpace: 'srgb', components: [0, 0, 0] } },
        },
      },
      mixed: mix({ colors: [{ color: '{base}' }] }),
    }),
  ).rejects.toThrow('does not support alternate legacy modes');
});
