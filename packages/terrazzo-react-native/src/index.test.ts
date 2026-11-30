import { build, defineConfig, parse } from '@terrazzo/parser';
import ts from 'typescript';
import { expect, test } from 'vitest';
import reactNative from './index.js';

type TokenSource = Record<string, unknown>;

async function generate(source: TokenSource): Promise<string> {
  const filename = new URL('https://example.com/tokens.json');
  const cwd = new URL('./', filename);
  const config = defineConfig({ plugins: [reactNative()] }, { cwd });
  const src = JSON.stringify(source);
  const parsed = await parse({ src, filename }, { config });
  const result = await build(parsed.tokens, { ...parsed, config });
  const file = result.outputFiles.find((file) => file.filename === 'tokens.ts');
  if (!file || typeof file.contents !== 'string') {
    throw new Error('Expected a generated TypeScript module.');
  }
  return file.contents;
}

test('generates an importable module of native values through the real Terrazzo pipeline', async () => {
  const contents = await generate({
    color: {
      $type: 'color',
      $value: { colorSpace: 'srgb', components: [1, 0, 0.5], alpha: 0.5 },
    },
    space: { $type: 'dimension', $value: { value: 24, unit: 'px' } },
    inset: { $type: 'dimension', $value: '{space}' },
    opacity: { $type: 'number', $value: 0.7 },
  });
  const compiled = ts.transpileModule(contents, {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  });
  const moduleURL = `data:text/javascript,${encodeURIComponent(compiled.outputText)}`;
  const generated = await import(/* @vite-ignore */ moduleURL);
  expect(generated.tokens).toEqual({
    color: '#ff008080',
    space: 24,
    inset: 24,
    opacity: 0.7,
  });
});

test('rejects rem dimensions instead of emitting a CSS unit into native styles', async () => {
  const generation = generate({
    space: { $type: 'dimension', $value: { value: 1, unit: 'rem' } },
  });
  await expect(generation).rejects.toThrow('space: only px dimensions');
});

test('rejects unsupported color spaces instead of silently changing their meaning', async () => {
  const generation = generate({
    color: {
      $type: 'color',
      $value: { colorSpace: 'display-p3', components: [1, 0, 0] },
    },
  });
  await expect(generation).rejects.toThrow('color: only sRGB colors');
});

test('identifies unsupported token types in build errors', async () => {
  const generation = generate({
    duration: { $type: 'duration', $value: { value: 200, unit: 'ms' } },
  });
  await expect(generation).rejects.toThrow('duration: token type "duration"');
});
