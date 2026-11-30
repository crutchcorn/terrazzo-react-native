import { build, defineConfig, parse, type Plugin } from '@terrazzo/parser';
import colorMix, {
  type ColorMixToken,
  type ColorMixValue,
} from 'terrazzo-color-mix';
import ts from 'typescript';
import { expect, test } from 'vitest';
import reactNative, { type ReactNativeOptions } from './index.js';

type TokenSource = Record<string, unknown>;

test('resolves ordinary OKLCH aliases through the standard parser', async () => {
  const tokens = await importTokens({
    base: {
      $type: 'color',
      $value: { colorSpace: 'oklch', components: [0.5, 0, 160], alpha: 0.5 },
    },
    semantic: { $type: 'color', $value: '{base}' },
    component: { $type: 'color', $value: '{semantic}' },
  });
  expect(tokens.component).toBe('#63636380');
});

test('consumes normalized mixes and chained OKLCH adjustments regardless of plugin order', async () => {
  const tokens = await importTokens(
    {
      darker: mixToken({
        colors: [{ color: '{semantic}' }],
        adjust: {
          lightness: { multiply: '{factor}' },
          alpha: { multiply: 0.5 },
        },
      }),
      lighter: mixToken({
        colors: [{ color: '{darker}' }],
        adjust: { lightness: { add: 0.1 } },
      }),
      alias: { $value: '{lighter}' },
      semantic: { $type: 'color', $value: '{base}' },
      base: {
        $type: 'color',
        $value: { colorSpace: 'oklch', components: [0.5, 0, 160], alpha: 0.5 },
      },
      factor: { $type: 'number', $value: 0.8 },
    },
    {},
    [colorMix()],
  );
  expect(tokens.darker).toBe('#48484840');
  expect(tokens.lighter).toBe('#63636340');
  expect(tokens.alias).toBe('#63636340');
});

test('uses color fallbacks and aliases when the producer is not registered', async () => {
  const tokens = await importTokens({
    mixed: mixToken({
      colors: [{ color: { colorSpace: 'srgb', components: [1, 1, 1] } }],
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
    shadow: {
      $type: 'shadow',
      $value: {
        color: '{semantic}',
        offsetX: { value: 0, unit: 'px' },
        offsetY: { value: 2, unit: 'px' },
        blur: { value: 4, unit: 'px' },
        spread: { value: 0, unit: 'px' },
      },
    },
    gradient: {
      $type: 'gradient',
      $value: [
        { color: '{semantic}', position: 0 },
        { color: '{semantic}', position: 1 },
      ],
    },
  });
  expect(tokens.mixed).toBe('#ff00ffff');
  expect(tokens.semantic).toBe('#ff00ffff');
  expect(tokens.border).toEqual({
    borderColor: '#ff00ffff',
    borderWidth: 1,
    borderStyle: 'solid',
  });
  expect(tokens.shadow).toEqual({ boxShadow: '0px 2px 4px 0px #ff00ffff' });
  expect(tokens.gradient).toEqual({
    backgroundImage: 'linear-gradient(180deg, #ff00ffff 0%, #ff00ffff 100%)',
  });
});

test('ignores unsupported recipe metadata when the producer is absent', async () => {
  const tokens = await importTokens({ mixed: mixToken({ colors: [] }) });
  expect(tokens.mixed).toBe('#ff00ffff');
});

test('uses extended color references in borders, shadows, gradients, and their aliases', async () => {
  const tokens = await importTokens(
    {
      mixed: {
        ...mixToken({
          colorSpace: 'oklch',
          colors: [
            { color: '{white}', weight: 0.5 },
            { color: '{black}', weight: 0.5 },
          ],
        }),
        $value: '{black}',
      },
      semantic: { $type: 'color', $value: '{mixed}' },
      white: {
        $type: 'color',
        $value: { colorSpace: 'srgb', components: [1, 1, 1] },
      },
      black: {
        $type: 'color',
        $value: { colorSpace: 'srgb', components: [0, 0, 0] },
      },
      border: {
        $type: 'border',
        $value: {
          color: '{semantic}',
          width: { value: 1, unit: 'px' },
          style: 'solid',
        },
      },
      'border-alias': { $type: 'border', $value: '{border}' },
      shadow: {
        $type: 'shadow',
        $value: {
          color: '{mixed}',
          offsetX: { value: 0, unit: 'px' },
          offsetY: { value: 2, unit: 'px' },
          blur: { value: 4, unit: 'px' },
          spread: { value: 0, unit: 'px' },
        },
      },
      'shadow-alias': { $type: 'shadow', $value: '{shadow}' },
      gradient: {
        $type: 'gradient',
        $value: [
          { color: '{mixed}', position: 0 },
          { color: '{white}', position: 1 },
        ],
      },
      'gradient-alias': { $type: 'gradient', $value: '{gradient}' },
    },
    {},
    [colorMix()],
  );
  expect(tokens.mixed).toBe('#636363ff');
  expect(tokens.semantic).toBe('#636363ff');
  expect(tokens.border).toEqual({
    borderColor: '#636363ff',
    borderWidth: 1,
    borderStyle: 'solid',
  });
  expect(tokens['border-alias']).toEqual(tokens.border);
  expect(tokens.shadow).toEqual({ boxShadow: '0px 2px 4px 0px #636363ff' });
  expect(tokens['shadow-alias']).toEqual(tokens.shadow);
  expect(tokens.gradient).toEqual({
    backgroundImage: 'linear-gradient(180deg, #636363ff 0%, #ffffffff 100%)',
  });
  expect(tokens['gradient-alias']).toEqual(tokens.gradient);
});

test('preserves premultiplied alpha when mixing with a transparent color', async () => {
  const tokens = await importTokens(
    {
      red: {
        $type: 'color',
        $value: { colorSpace: 'srgb', components: [1, 0, 0] },
      },
      mixed: mixToken({
        colors: [
          { color: '{red}' },
          { color: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0 } },
        ],
      }),
    },
    {},
    [colorMix()],
  );
  expect(tokens.mixed).toBe('#ff000080');
});

test('performs OKLCH adjustments before native gamut mapping', async () => {
  const tokens = await importTokens(
    {
      base: {
        $type: 'color',
        $value: { colorSpace: 'oklch', components: [0.7, 0.3, 160] },
      },
      derived: mixToken({
        colors: [{ color: '{base}' }],
        adjust: { chroma: { multiply: 0.1 } },
      }),
      expected: {
        $type: 'color',
        $value: { colorSpace: 'oklch', components: [0.7, 0.03, 160] },
      },
    },
    {},
    [colorMix()],
  );
  expect(tokens.derived).toBe(tokens.expected);
  expect(tokens.derived).not.toBe(tokens.base);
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
  options: ReactNativeOptions = {},
  plugins: Plugin[] = [],
  filename = new URL('https://example.com/tokens.json'),
): Promise<string> {
  const cwd = new URL('./', filename);
  const config = defineConfig(
    { plugins: [reactNative(options), ...plugins] },
    { cwd },
  );
  const src = JSON.stringify(source);
  const parsed = await parse({ src, filename }, { config });
  const result = await build(parsed.tokens, { ...parsed, config });
  const file = result.outputFiles.find((file) => file.filename === 'tokens.ts');
  if (!file || typeof file.contents !== 'string') {
    throw new Error('Expected a generated TypeScript module.');
  }
  return file.contents;
}

type GeneratedTokens = Record<string, unknown>;

interface GeneratedModule {
  tokens: GeneratedTokens;
  contexts?: Record<string, GeneratedTokens>;
}

async function importModule(contents: string): Promise<GeneratedModule> {
  const compiled = ts.transpileModule(contents, {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  });
  const moduleURL = `data:text/javascript,${encodeURIComponent(compiled.outputText)}`;
  return import(/* @vite-ignore */ moduleURL);
}

async function importTokens(
  source: TokenSource,
  options: ReactNativeOptions = {},
  plugins: Plugin[] = [],
): Promise<GeneratedTokens> {
  const generated = await importModule(
    await generate(source, options, plugins),
  );
  return generated.tokens;
}

const resolverFile = new URL('https://example.com/tokens.resolver.json');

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

const themes = { light: { theme: 'light' }, dark: { theme: 'dark' } };

test('generates an importable module of native values through the real Terrazzo pipeline', async () => {
  const tokens = await importTokens({
    color: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [1, 0, 0.5], alpha: 0.5 },
    },
    space: { $type: 'dimension', $value: { value: 24, unit: 'px' } },
    inset: { $type: 'dimension', $value: '{space}' },
    opacity: { $type: 'number', $value: 0.7 },
  });
  expect(tokens).toEqual({
    color: '#ff008080',
    space: 24,
    inset: 24,
    opacity: 0.7,
  });
});

test('converts rem dimensions with a configurable root size', async () => {
  const source = {
    space: { $type: 'dimension', $value: { value: 1.5, unit: 'rem' } },
  };
  const defaults = await importTokens(source);
  const customized = await importTokens(source, { rootFontSize: 20 });
  expect(defaults.space).toBe(24);
  expect(customized.space).toBe(30);
});

test('converts perceptual and linear colors to sRGB hex while preserving alpha', async () => {
  const tokens = await importTokens({
    red: {
      $type: 'color',
      $value: {
        colorSpace: 'oklch',
        components: [0.62795536, 0.2576833, 29.2339],
        alpha: 0.5,
      },
    },
    gray: {
      $type: 'color',
      $value: { colorSpace: 'srgb-linear', components: [0.5, 0.5, 0.5] },
    },
    green: {
      $type: 'color',
      $value: { colorSpace: 'hsl', components: [120, 100, 50] },
    },
  });
  expect(tokens).toEqual({
    red: '#ff000080',
    gray: '#bcbcbcff',
    green: '#00ff00ff',
  });
});

test('maps out-of-gamut P3 colors to a displayable sRGB color', async () => {
  const tokens = await importTokens({
    green: {
      $type: 'color',
      $value: { colorSpace: 'display-p3', components: [0, 1, 0], alpha: 0.25 },
    },
  });
  expect(tokens.green).toMatch(/^#[0-9a-f]{6}40$/);
  expect(tokens.green).not.toBe('#00ff0040');
});

test('resolves composite aliases and typography multipliers to native text styles', async () => {
  const tokens = await importTokens({
    family: { $type: 'fontFamily', $value: ['System', 'sans-serif'] },
    weight: { $type: 'fontWeight', $value: 'semi-bold' },
    size: { $type: 'dimension', $value: { value: 1.25, unit: 'rem' } },
    heading: {
      $type: 'typography',
      $value: {
        fontFamily: '{family}',
        fontWeight: '{weight}',
        fontSize: '{size}',
        letterSpacing: { value: 0.05, unit: 'em' },
        lineHeight: 1.5,
        fontStyle: 'italic',
      },
    },
    alias: { $type: 'typography', $value: '{heading}' },
  });
  const expected = {
    fontFamily: 'System',
    fontWeight: 600,
    fontSize: 20,
    letterSpacing: 1,
    lineHeight: 30,
    fontStyle: 'italic',
  };
  expect(tokens.family).toBe('System');
  expect(tokens.weight).toBe(600);
  expect(tokens.heading).toEqual(expected);
  expect(tokens.alias).toEqual(expected);
});

test('converts dimension line heights and optional native text properties', async () => {
  const tokens = await importTokens({
    body: {
      $type: 'typography',
      $value: {
        fontFamily: 'System',
        fontWeight: 400,
        letterSpacing: { value: 0, unit: 'px' },
        fontSize: { value: 16, unit: 'px' },
        lineHeight: { value: 1.5, unit: 'em' },
        textTransform: 'uppercase',
        textDecoration: 'underline',
        fontVariant: 'tabular-nums',
        fontVariationSettings: "'wght' 400",
      },
    },
  });
  expect(tokens.body).toEqual({
    fontFamily: 'System',
    fontWeight: 400,
    letterSpacing: 0,
    fontSize: 16,
    lineHeight: 24,
    textTransform: 'uppercase',
    textDecorationLine: 'underline',
    fontVariant: ['tabular-nums'],
    fontVariationSettings: "'wght' 400",
  });
});

test('converts border and standalone stroke tokens into native values', async () => {
  const tokens = await importTokens({
    stroke: { $type: 'strokeStyle', $value: 'dashed' },
    border: {
      $type: 'border',
      $value: {
        width: { value: 0.125, unit: 'rem' },
        style: '{stroke}',
        color: { colorSpace: 'srgb', components: [1, 0, 0] },
      },
    },
  });
  expect(tokens.stroke).toBe('dashed');
  expect(tokens.border).toEqual({
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#ff0000ff',
  });
});

test('preserves multiple shadows, spread, inset, and nested aliases', async () => {
  const tokens = await importTokens({
    ink: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.5 },
    },
    shadows: {
      $type: 'shadow',
      $value: [
        {
          color: '{ink}',
          offsetX: { value: 0, unit: 'px' },
          offsetY: { value: 0.25, unit: 'rem' },
          blur: { value: 8, unit: 'px' },
          spread: { value: -1, unit: 'px' },
        },
        {
          color: '{ink}',
          offsetX: { value: 1, unit: 'px' },
          offsetY: { value: 2, unit: 'px' },
          blur: { value: 0, unit: 'px' },
          spread: { value: 0, unit: 'px' },
          inset: true,
        },
      ],
    },
  });
  expect(tokens.shadows).toEqual({
    boxShadow: '0px 4px 8px -1px #00000080, inset 1px 2px 0px 0px #00000080',
  });
});

test('converts gradient stops and configurable direction without a runtime library', async () => {
  const source = {
    start: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [1, 0, 0] },
    },
    gradient: {
      $type: 'gradient',
      $value: [
        { color: '{start}', position: 0 },
        { color: { colorSpace: 'srgb', components: [0, 0, 1] }, position: 1 },
      ],
    },
  };
  const defaults = await importTokens(source);
  const rotated = await importTokens(source, { gradientAngle: 90 });
  expect(defaults.gradient).toEqual({
    backgroundImage: 'linear-gradient(180deg, #ff0000ff 0%, #0000ffff 100%)',
  });
  expect(rotated.gradient).toEqual({
    backgroundImage: 'linear-gradient(90deg, #ff0000ff 0%, #0000ffff 100%)',
  });
});

test('rejects em dimensions without a font-size context', async () => {
  const generation = generate({
    space: { $type: 'dimension', $value: { value: 1, unit: 'em' } },
  });
  await expect(generation).rejects.toThrow('space: em dimensions require');
});

test('rejects unsupported border styles instead of silently substituting a solid border', async () => {
  const generation = generate({
    border: {
      $type: 'border',
      $value: {
        width: { value: 1, unit: 'px' },
        style: 'double',
        color: { colorSpace: 'srgb', components: [0, 0, 0] },
      },
    },
  });
  await expect(generation).rejects.toThrow(
    'border: React Native borders support only',
  );
});

test('rejects custom dash patterns without a native border mapping', async () => {
  const generation = generate({
    stroke: {
      $type: 'strokeStyle',
      $value: { dashArray: [{ value: 4, unit: 'px' }], lineCap: 'round' },
    },
  });
  await expect(generation).rejects.toThrow(
    'stroke: React Native borders support only',
  );
});

test('rejects unsupported typography properties instead of dropping them', async () => {
  const generation = generate({
    body: {
      $type: 'typography',
      $value: {
        fontFamily: 'System',
        fontWeight: 400,
        fontSize: { value: 16, unit: 'px' },
        letterSpacing: { value: 0, unit: 'px' },
        lineHeight: 1.5,
        fontVariantCaps: 'all-small-caps',
      },
    },
  });
  await expect(generation).rejects.toThrow(
    'body: Typography property "fontVariantCaps"',
  );
});

test('validates incomplete typography through Terrazzo before conversion', async () => {
  const generation = generate({
    body: { $type: 'typography', $value: { lineHeight: 1.5 } },
  });
  await expect(generation).rejects.toThrow(
    'Missing required property "fontSize"',
  );
});

test('validates conversion options before a build', () => {
  expect(() => reactNative({ rootFontSize: 0 })).toThrow('rootFontSize');
  expect(() => reactNative({ rootFontSize: NaN })).toThrow('rootFontSize');
  expect(() => reactNative({ gradientAngle: Infinity })).toThrow(
    'gradientAngle',
  );
});

test('rejects unsupported token types with a token ID in the error', async () => {
  const generation = generate({
    duration: {
      $type: 'duration',
      $value: { value: 200, unit: 'ms' },
    },
  });
  await expect(generation).rejects.toThrow('duration: Token type "duration"');
});

test('generates the tokens that differ between resolver contexts', async () => {
  const source = themed(
    {
      'color.foreground': { $type: 'color', $value: '{color.ink}' },
      'space.page': { $type: 'dimension', $value: { value: 16, unit: 'px' } },
    },
    {
      'color.foreground': { $type: 'color', $value: '{color.paper}' },
      'space.page': { $type: 'dimension', $value: { value: 16, unit: 'px' } },
    },
    {
      color: {
        $type: 'color',
        ink: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } },
        paper: { $value: { colorSpace: 'srgb', components: [1, 1, 1] } },
        tint: mixToken({
          colors: [{ color: '{color.foreground}' }],
          adjust: { alpha: { multiply: 0.5 } },
        }),
      },
    },
  );
  const contents = await generate(
    source,
    { contexts: themes },
    [colorMix()],
    resolverFile,
  );
  const { tokens, contexts } = await importModule(contents);
  expect(tokens['color.foreground']).toBe('#000000ff');
  expect(tokens['color.tint']).toBe('#00000080');
  expect(contexts).toEqual({
    light: { 'color.foreground': '#000000ff', 'color.tint': '#00000080' },
    dark: { 'color.foreground': '#ffffffff', 'color.tint': '#ffffff80' },
  });
});

test('omits contexts from the module unless they are configured', async () => {
  const contents = await generate(
    themed(
      {
        ink: {
          $type: 'color',
          $value: { colorSpace: 'srgb', components: [0, 0, 0] },
        },
      },
      {
        ink: {
          $type: 'color',
          $value: { colorSpace: 'srgb', components: [1, 1, 1] },
        },
      },
      {},
    ),
    {},
    [],
    resolverFile,
  );
  const generated = await importModule(contents);
  expect(generated.tokens).toEqual({ ink: '#000000ff' });
  expect(generated.contexts).toBeUndefined();
});

test('rejects invalid context inputs with the context name', async () => {
  const generation = generate(
    themed({}, {}, {}),
    { contexts: { dim: { theme: 'dim' } } },
    [],
    resolverFile,
  );
  await expect(generation).rejects.toThrow('Context "dim":');
});

test('rejects tokens that only some contexts define', async () => {
  const red = { colorSpace: 'srgb', components: [1, 0, 0] };
  const accent = { accent: { $type: 'color', $value: red } };
  await expect(
    generate(themed({}, accent, {}), { contexts: themes }, [], resolverFile),
  ).rejects.toThrow(
    'accent is defined in context "dark" but not in the default context.',
  );
  await expect(
    generate(themed(accent, {}, {}), { contexts: themes }, [], resolverFile),
  ).rejects.toThrow('accent is not defined in context "dark".');
});

test('generates only included tokens, while aliases still resolve through excluded ones', async () => {
  const tokens = await importTokens(
    {
      ramp: {
        $type: 'color',
        blue: { $value: { colorSpace: 'srgb', components: [0, 0, 1] } },
      },
      color: { $type: 'color', link: { $value: '{ramp.blue}' } },
      space: {
        $type: 'dimension',
        small: { $value: { value: 4, unit: 'px' } },
        debug: { $value: { value: 99, unit: 'px' } },
      },
    },
    { include: ['color.*', 'space.*'], exclude: ['space.debug'] },
  );
  expect(tokens).toEqual({ 'color.link': '#0000ffff', 'space.small': 4 });
});

test('can skip token types without a native mapping', async () => {
  const tokens = await importTokens(
    {
      duration: { $type: 'duration', $value: { value: 200, unit: 'ms' } },
      easing: { $type: 'cubicBezier', $value: [0.4, 0, 0.2, 1] },
      flag: { $type: 'boolean', $value: true },
      space: { $type: 'dimension', $value: { value: 8, unit: 'px' } },
    },
    { unsupported: 'skip' },
  );
  expect(tokens).toEqual({ space: 8 });
  // Values that a supported type can't express still fail.
  await expect(
    generate(
      { space: { $type: 'dimension', $value: { value: 1, unit: 'em' } } },
      { unsupported: 'skip' },
    ),
  ).rejects.toThrow('space: em dimensions require');
  expect(() =>
    reactNative({ unsupported: 'ignore' as unknown as 'skip' }),
  ).toThrow("unsupported must be 'error' or 'skip'.");
});

test('applies token filters to every context', async () => {
  const black = { colorSpace: 'srgb', components: [0, 0, 0] };
  const white = { colorSpace: 'srgb', components: [1, 1, 1] };
  const contents = await generate(
    themed(
      {
        ink: { $type: 'color', $value: black },
        debug: { $type: 'color', $value: black },
      },
      {
        ink: { $type: 'color', $value: white },
        debug: { $type: 'color', $value: white },
      },
      {},
    ),
    { contexts: themes, exclude: ['debug'] },
    [],
    resolverFile,
  );
  const { tokens, contexts } = await importModule(contents);
  expect(tokens).toEqual({ ink: '#000000ff' });
  expect(contexts).toEqual({
    light: { ink: '#000000ff' },
    dark: { ink: '#ffffffff' },
  });
});
