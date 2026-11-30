import type {
  Plugin,
  ResolverInput,
  TokenNormalizedSet,
} from '@terrazzo/parser';
import { CachedWildcardMatcher, parseColor } from '@terrazzo/token-tools';
import {
  color,
  convertToken,
  hasNativeMapping,
  type ConversionOptions,
} from './convert.js';
import { applyColorOverrides } from './color-overrides.js';

export interface ReactNativeOptions extends Partial<ConversionOptions> {
  /**
   * Resolver contexts to generate alongside the default tokens, by name. Each
   * context lists the tokens whose values differ between the configured
   * contexts, e.g. `{ light: { theme: 'light' }, dark: { theme: 'dark' } }`.
   */
  contexts?: Record<string, ResolverInput>;
  /** Token ID globs to generate, such as `['color.*', 'space.*']`. Defaults to all. */
  include?: string[];
  /** Token ID globs to leave out of the generated module. */
  exclude?: string[];
  /**
   * What to do with token types that have no React Native mapping (duration,
   * cubic Bézier, transition, boolean, string, and link): fail the build
   * (`'error'`, the default) or leave them out (`'skip'`).
   */
  unsupported?: 'error' | 'skip';
}

const format = 'react-native';
const colorMixFormat = 'terrazzo-color-mix';

export default function reactNative(options: ReactNativeOptions = {}): Plugin {
  const rootFontSize = options.rootFontSize ?? 16;
  const gradientAngle = options.gradientAngle ?? 180;
  if (!Number.isFinite(rootFontSize) || rootFontSize <= 0)
    throw new Error('rootFontSize must be a positive finite number.');
  if (!Number.isFinite(gradientAngle))
    throw new Error('gradientAngle must be finite.');
  const unsupported = options.unsupported ?? 'error';
  if (unsupported !== 'error' && unsupported !== 'skip')
    throw new Error("unsupported must be 'error' or 'skip'.");
  const conversionOptions = { rootFontSize, gradientAngle };
  const contexts = Object.entries(options.contexts ?? {});
  const matcher = new CachedWildcardMatcher();
  const included = options.include
    ? matcher.tokenIDMatch(options.include)
    : () => true;
  const excluded = options.exclude
    ? matcher.tokenIDMatch(options.exclude)
    : () => false;
  return {
    name: 'terrazzo-react-native',
    transform({ tokens, resolver, setTransform, getTransforms }) {
      // Optional plugin protocol; no dependency lookup or runtime import is needed.
      function colorOverrides(input: ResolverInput) {
        const colorTransforms = getTransforms({
          format: colorMixFormat,
          input,
        });
        const colorValues = colorTransforms.map((transform) => {
          if (typeof transform.value !== 'string')
            throw new Error('Expected a CSS color from terrazzo-color-mix.');
          const value = parseColor(transform.value);
          return [transform.token.id, value] as const;
        });
        return new Map(colorValues);
      }
      const defaultColors = colorOverrides({});

      function convertSet(
        set: TokenNormalizedSet,
        input: ResolverInput,
        name?: string,
      ) {
        const colors = colorOverrides(input);
        // A producer that published the default context but not this one would
        // leave its recipes on their fallback colors.
        if (defaultColors.size > 0 && colors.size === 0)
          throw new Error(
            `terrazzo-color-mix published no colors for ${resolver.getPermutationID(input)}.`,
          );
        for (const [id, token] of Object.entries(set)) {
          if (!included(id) || excluded(id)) continue;
          if (unsupported === 'skip' && !hasNativeMapping(token.$type))
            continue;
          // Terrazzo stores transforms only for tokens in the default context.
          if (!Object.hasOwn(tokens, id))
            throw new Error(
              `${id} is defined in context "${name}" but not in the default context.`,
            );
          const override = colors.get(id);
          const resolved = applyColorOverrides(token, set, colors);
          const converted = override
            ? color(override)
            : convertToken(resolved, conversionOptions);
          const value = JSON.stringify(converted);
          setTransform(id, { format, value, input });
        }
      }

      convertSet(tokens, {});
      for (const [name, input] of contexts) {
        try {
          resolver.isValidInput(input, true);
        } catch (cause) {
          const message =
            cause instanceof Error ? cause.message : String(cause);
          throw new Error(`Context "${name}": ${message}`, { cause });
        }
        convertSet(resolver.apply(input), input, name);
      }
    },
    build({ getTransforms, outputFile }) {
      const values = (input: ResolverInput) =>
        new Map(
          getTransforms({ format, input }).map(
            ({ token, value }) => [token.id, value] as const,
          ),
        );
      const defaults = values({});
      const entries = [...defaults].map(
        ([id, value]) => `  ${JSON.stringify(id)}: ${value},`,
      );
      const contents = [
        '// Generated by terrazzo-react-native. Do not edit.',
        'export const tokens = {',
        ...entries,
        '} as const;',
        '',
      ];
      if (contexts.length > 0) {
        const contextValues = contexts.map(
          ([name, input]) => [name, values(input)] as const,
        );
        // Every context carries the same keys: the tokens whose value differs
        // from the default in any context.
        const varying = new Set<string>();
        for (const [, set] of contextValues) {
          for (const [id, value] of defaults)
            if (set.get(id) !== value) varying.add(id);
        }
        const ordered = [...defaults.keys()].filter((id) => varying.has(id));
        contents.push('export const contexts = {');
        for (const [name, set] of contextValues) {
          contents.push(`  ${JSON.stringify(name)}: {`);
          for (const id of ordered) {
            const value = set.get(id);
            if (value === undefined)
              throw new Error(`${id} is not defined in context "${name}".`);
            contents.push(`    ${JSON.stringify(id)}: ${value},`);
          }
          contents.push('  },');
        }
        contents.push('} as const;', '');
      }
      outputFile('tokens.ts', contents.join('\n'));
    },
  };
}
