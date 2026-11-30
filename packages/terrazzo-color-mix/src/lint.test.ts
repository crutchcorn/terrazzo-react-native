import {
  defineConfig,
  lintRunner,
  Logger,
  parse,
  RECOMMENDED_CONFIG,
  type Config,
  type LogEntry,
  type ConfigInit,
  type ParseResult,
} from '@terrazzo/parser';
import { expect, test } from 'vitest';
import colorMix, { type ColorMixValue } from './index.js';

type Rules = NonNullable<NonNullable<Config['lint']>['rules']>;
type Source = Record<string, unknown>;
type InlineColor = Exclude<ColorMixValue['colors'][number]['color'], string>;
const black = {
  colorSpace: 'oklch',
  components: [0, 0, 0],
} satisfies InlineColor;
const white = {
  colorSpace: 'oklch',
  components: [1, 0, 0],
} satisfies InlineColor;

class DiagnosticLogger extends Logger {
  warnings: LogEntry[] = [];
  errors: LogEntry[] = [];
  override warn(...entries: LogEntry[]): void {
    this.warnings.push(...entries);
  }
  override error(...entries: LogEntry[]): void {
    this.errors.push(...entries);
    super.error(...entries);
  }
}

function mix(recipe: ColorMixValue): Source {
  return {
    $type: 'color',
    $value: black,
    $extensions: { 'terrazzo-color-mix': recipe },
  };
}

interface LintResult extends ParseResult {
  logger: DiagnosticLogger;
  config: ConfigInit;
}

async function lint(
  source: Source,
  rules: Rules = {},
  logger = new DiagnosticLogger(),
): Promise<LintResult> {
  const filename = new URL('https://example.com/palette.json');
  const config = defineConfig(
    {
      plugins: [colorMix()],
      lint: {
        rules: {
          ...RECOMMENDED_CONFIG,
          'color-mix/valid-recipe': 'error',
          'color-mix/valid-color': 'error',
          ...rules,
        },
      },
    },
    { cwd: new URL('./', filename), logger },
  );
  const src = JSON.stringify(source, null, 2);
  const parsed = await parse({ src, filename }, { config, logger });
  return { ...parsed, logger, config };
}

test('lints valid recipes and forward references without running an output plugin', async () => {
  await lint({
    derived: mix({
      colors: [{ color: '{base}' }],
      adjust: { lightness: { multiply: '{factor}' } },
    }),
    base: { $type: 'color', $value: white },
    factor: { $type: 'number', $value: 0.5 },
  });
});

test('reports malformed recipes in the lint step with their source file', async () => {
  const logger = new DiagnosticLogger();
  await expect(
    lint({ brand: mix({ colors: [] }) }, {}, logger),
  ).rejects.toThrow('brand: colors:');
  const diagnostic = logger.errors.find(
    (entry) => entry.label === 'color-mix/valid-recipe',
  );
  expect(diagnostic?.src).toContain('terrazzo-color-mix');
  expect(diagnostic?.node?.loc.start.line).toBeGreaterThan(1);
});

test('rejects recipes on non-color tokens', async () => {
  const token = {
    ...mix({ colors: [{ color: black }] }),
    $type: 'number',
    $value: 1,
  };
  await expect(lint({ brand: token })).rejects.toThrow(
    'Color-mix recipes require a color token',
  );
});

test('recipe validation supports warning and off severities', async () => {
  const source = { brand: mix({ colors: [] }) };
  const warned = await lint(source, { 'color-mix/valid-recipe': 'warn' });
  expect(
    warned.logger.warnings.some(
      (entry) => entry.label === 'color-mix/valid-recipe',
    ),
  ).toBe(true);
  const disabled = await lint(source, { 'color-mix/valid-recipe': 'off' });
  expect(disabled.logger.warnings).toEqual([]);
});

test('normal naming and description rules still apply to the owning token', async () => {
  const result = await lint(
    { BadName: mix({ colors: [{ color: black }] }) },
    {
      'core/descriptions': 'warn',
      'core/consistent-naming': ['warn', { format: 'kebab-case' }],
    },
  );
  expect(
    result.logger.warnings.some((entry) => entry.label === 'core/descriptions'),
  ).toBe(true);
  expect(
    result.logger.warnings.some(
      (entry) => entry.label === 'core/consistent-naming',
    ),
  ).toBe(true);
});

test('reports unknown recipe color references before a build', async () => {
  await expect(
    lint({ brand: mix({ colors: [{ color: '{missing}' }] }) }),
  ).rejects.toThrow('brand: Unknown token reference: {missing}');
});

test('reports recipe references to non-color tokens', async () => {
  await expect(
    lint({
      brand: mix({ colors: [{ color: '{spacing}' }] }),
      spacing: { $type: 'dimension', $value: { value: 4, unit: 'px' } },
    }),
  ).rejects.toThrow('{spacing} must reference a color token');
});

test('reports invalid number operands and zero weights in the lint step', async () => {
  await expect(
    lint({
      brand: mix({
        colors: [{ color: black }],
        adjust: { lightness: { multiply: '{factor}' } },
      }),
      factor: { $type: 'color', $value: black },
    }),
  ).rejects.toThrow('{factor} must reference a finite number token');
  await expect(
    lint({ brand: mix({ colors: [{ color: black, weight: 0 }] }) }),
  ).rejects.toThrow('positive total');
});

test('reports cycles through recipes and normal aliases', async () => {
  await expect(
    lint({
      brand: mix({ colors: [{ color: '{semantic}' }] }),
      semantic: { $type: 'color', $value: '{brand}' },
    }),
  ).rejects.toThrow('Circular color-mix reference');
});

test('core valid-color catches out-of-range inline recipe colors with precise locations', async () => {
  const logger = new DiagnosticLogger();
  await expect(
    lint(
      {
        brand: mix({
          colors: [{ color: { colorSpace: 'srgb', components: [2, 0, 0] } }],
        }),
      },
      {},
      logger,
    ),
  ).rejects.toThrow('Invalid range for color space srgb');
  const diagnostic = logger.errors.find(
    (entry) => entry.label === 'color-mix/valid-color',
  );
  expect(diagnostic?.node?.type).toBe('Array');
  expect(diagnostic?.src).toContain('"components"');
});

test('core valid-color catches unknown properties inside inline recipe colors', async () => {
  await expect(
    lint({
      brand: mix({ colors: [{ color: { ...black, unexpected: true } }] }),
    }),
  ).rejects.toThrow('Unknown property "unexpected"');
});

test('validates recipe alpha before converting colors', async () => {
  await expect(
    lint({ brand: mix({ colors: [{ color: { ...black, alpha: 2 } }] }) }),
  ).rejects.toThrow('brand: colors.0.color.alpha:');
});

test('core valid-color checks inline colors after resolving number references', async () => {
  await expect(
    lint({
      red: { $type: 'number', $value: 2 },
      brand: mix({
        colors: [
          { color: { colorSpace: 'srgb', components: ['{red}', 0, 0] } },
        ],
      }),
    }),
  ).rejects.toThrow('Invalid range for color space srgb');
});

test('reports inline channel references to non-number tokens', async () => {
  await expect(
    lint({
      brand: mix({
        colors: [
          {
            color: {
              colorSpace: 'oklch',
              components: ['{other}', 0, 0],
            },
          },
        ],
      }),
      other: { $type: 'color', $value: black },
    }),
  ).rejects.toThrow('{other} must reference a finite number token');
});

test('supports explicit warning severity for recipe color validation', async () => {
  const result = await lint(
    {
      brand: mix({
        colors: [{ color: { colorSpace: 'srgb', components: [2, 0, 0] } }],
      }),
    },
    { 'color-mix/valid-color': 'warn' },
  );
  expect(
    result.logger.warnings.some(
      (entry) => entry.label === 'color-mix/valid-color',
    ),
  ).toBe(true);
});

test('configures recipe color validation independently of core validation', async () => {
  const source = {
    brand: mix({
      colors: [{ color: { colorSpace: 'srgb', components: [2, 0, 0] } }],
    }),
  };
  await lint(source, { 'color-mix/valid-color': 'off' });
  await expect(
    lint(source, {
      'core/valid-color': 'off',
      'color-mix/valid-color': 'error',
    }),
  ).rejects.toThrow('Invalid range');
});

test('core colorspace checks inline declarations in recipes', async () => {
  await expect(
    lint(
      {
        brand: mix({
          colors: [{ color: { colorSpace: 'srgb', components: [0, 0, 0] } }],
        }),
      },
      {
        'color-mix/colorspace': ['error', { colorSpace: 'oklch' }],
      },
    ),
  ).rejects.toThrow('Color brand not in colorspace oklch');
});

test('core colorspace checks the declared interpolation space rather than internal storage', async () => {
  const source = {
    brand: mix({ colorSpace: 'srgb', colors: [{ color: black }] }),
  };
  await expect(
    lint(source, {
      'color-mix/colorspace': ['error', { colorSpace: 'oklch' }],
    }),
  ).rejects.toThrow('not in colorspace oklch');
  await lint(
    {
      brand: {
        ...mix({
          colorSpace: 'srgb',
          colors: [{ color: { colorSpace: 'srgb', components: [0, 0, 0] } }],
        }),
        $value: { colorSpace: 'srgb', components: [0, 0, 0] },
      },
    },
    {
      'color-mix/colorspace': ['error', { colorSpace: 'srgb' }],
    },
  );
});

test('core max-gamut checks inline recipe inputs', async () => {
  await expect(
    lint(
      {
        brand: mix({
          colors: [
            { color: { colorSpace: 'display-p3', components: [0, 1, 0] } },
          ],
        }),
      },
      {
        'color-mix/max-gamut': ['error', { gamut: 'srgb' }],
      },
    ),
  ).rejects.toThrow('Color brand is outside srgb gamut');
});

test('core max-gamut checks the computed result before output gamut mapping', async () => {
  await expect(
    lint(
      {
        brand: mix({
          colors: [
            { color: { colorSpace: 'oklch', components: [0.5, 0.01, 160] } },
          ],
          adjust: { chroma: { multiply: 100 } },
        }),
      },
      {
        'color-mix/max-gamut': ['error', { gamut: 'srgb' }],
      },
    ),
  ).rejects.toThrow('Color brand is outside srgb gamut');
});

test('ignore globs apply to all recipe colors using their owning token ID', async () => {
  await lint(
    {
      brand: {
        green: mix({
          colors: [
            { color: { colorSpace: 'display-p3', components: [0, 1, 0] } },
          ],
        }),
      },
    },
    {
      'color-mix/max-gamut': ['error', { gamut: 'srgb', ignore: ['brand.*'] }],
      'color-mix/colorspace': [
        'error',
        { colorSpace: 'oklch', ignore: ['brand.*'] },
      ],
    },
  );
});

test('contrast rejects computed colors even when their fallbacks pass', async () => {
  await expect(
    lint(
      {
        foreground: mix({ colors: [{ color: white }] }),
        background: { $type: 'color', $value: white },
      },
      {
        'color-mix/min-contrast': [
          'error',
          { pairs: [{ foreground: 'foreground', background: 'background' }] },
        ],
      },
    ),
  ).rejects.toThrow('Pair 1 failed');
});

test('contrast accepts computed aliases even when their fallbacks fail', async () => {
  await lint(
    {
      derived: { ...mix({ colors: [{ color: black }] }), $value: white },
      foreground: { $type: 'color', $value: '{derived}' },
      background: { $type: 'color', $value: white },
    },
    {
      'color-mix/min-contrast': [
        'error',
        {
          level: 'AAA',
          pairs: [{ foreground: 'foreground', background: 'background' }],
        },
      ],
    },
  );
});

test('an invalid recipe does not hide contrast failures in other pairs', async () => {
  await expect(
    lint(
      {
        invalid: mix({ colors: [] }),
        foreground: mix({ colors: [{ color: white }] }),
        background: { $type: 'color', $value: white },
      },
      {
        'color-mix/valid-recipe': 'warn',
        'color-mix/min-contrast': [
          'error',
          {
            pairs: [
              { foreground: 'invalid', background: 'background' },
              { foreground: 'foreground', background: 'background' },
            ],
          },
        ],
      },
    ),
  ).rejects.toThrow('Pair 2 failed');
});

test('contrast uses Terrazzo level and large-text options', async () => {
  const source = {
    foreground: mix({
      colors: [{ color: { colorSpace: 'srgb', components: [0.5, 0.5, 0.5] } }],
    }),
    background: { $type: 'color', $value: white },
  };
  await lint(source, {
    'color-mix/min-contrast': [
      'error',
      {
        level: 'AA',
        pairs: [
          {
            foreground: 'foreground',
            background: 'background',
            largeText: true,
          },
        ],
      },
    ],
  });
  await expect(
    lint(source, {
      'color-mix/min-contrast': [
        'error',
        {
          level: 'AAA',
          pairs: [{ foreground: 'foreground', background: 'background' }],
        },
      ],
    }),
  ).rejects.toThrow('AAA');
});

test('lint projections leave parsed values, metadata, and config unchanged', async () => {
  const parsed = await lint(
    { brand: mix({ colors: [{ color: black }] }) },
    {
      'color-mix/max-gamut': ['error', { gamut: 'srgb' }],
      'color-mix/colorspace': ['error', { colorSpace: 'oklch' }],
    },
  );
  const before = JSON.stringify({
    tokens: parsed.tokens,
    rules: parsed.config.lint.rules,
  });
  await lintRunner({ ...parsed, logger: parsed.logger });
  expect(
    JSON.stringify({ tokens: parsed.tokens, rules: parsed.config.lint.rules }),
  ).toBe(before);
});

test('core color settings do not enable recipe policies', async () => {
  const source = {
    brand: mix({
      colors: [{ color: { colorSpace: 'display-p3', components: [0, 1, 0] } }],
    }),
  };
  const parsed = await lint(source, {
    'core/max-gamut': ['error', { gamut: 'srgb' }],
  });
  expect(parsed.config.lint.rules['color-mix/max-gamut']).toBeUndefined();
  await expect(
    lint(source, {
      'color-mix/max-gamut': ['error', { gamut: 'srgb' }],
    }),
  ).rejects.toThrow('Color brand is outside srgb gamut');
});

test('recipe contrast leaves explicitly configured fallback checks enabled', async () => {
  const source = {
    derived: { ...mix({ colors: [{ color: black }] }), $value: white },
    foreground: { $type: 'color', $value: '{derived}' },
    background: { $type: 'color', $value: white },
  };
  const pair = { foreground: 'foreground', background: 'background' };
  const logger = new DiagnosticLogger();
  await expect(
    lint(
      source,
      {
        'color-mix/min-contrast': ['error', { pairs: [pair] }],
        'a11y/min-contrast': ['error', { pairs: [pair] }],
      },
      logger,
    ),
  ).rejects.toThrow('Pair 1 failed');
  expect(
    logger.errors.some((entry) => entry.label === 'a11y/min-contrast'),
  ).toBe(true);
  expect(
    logger.errors.some((entry) => entry.label === 'color-mix/min-contrast'),
  ).toBe(false);
});
