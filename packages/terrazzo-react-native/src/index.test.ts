import { build, defineConfig, parse } from '@terrazzo/parser';
import ts from 'typescript';
import { expect, test } from 'vitest';
import reactNative, { type ReactNativeOptions } from './index.js';

type TokenSource = Record<string, unknown>;

async function generate(
  source: TokenSource,
  options: ReactNativeOptions = {},
): Promise<string> {
  const filename = new URL('https://example.com/tokens.json');
  const cwd = new URL('./', filename);
  const config = defineConfig({ plugins: [reactNative(options)] }, { cwd });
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

async function importTokens(
  source: TokenSource,
  options: ReactNativeOptions = {},
): Promise<GeneratedTokens> {
  const contents = await generate(source, options);
  const compiled = ts.transpileModule(contents, {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  });
  const moduleURL = `data:text/javascript,${encodeURIComponent(compiled.outputText)}`;
  const generated = await import(/* @vite-ignore */ moduleURL);
  return generated.tokens;
}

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
