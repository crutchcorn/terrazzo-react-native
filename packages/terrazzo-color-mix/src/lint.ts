import type { AnyNode, ObjectNode, ValueNode } from '@humanwhocodes/momoa';
import { getObjMember } from '@terrazzo/json-schema-tools';
import {
  RECOMMENDED_CONFIG,
  type ColorTokenNormalized,
  type ColorValueNormalized,
  type Config,
  type LintReportDescriptor,
  type LintRule,
  type LintRuleContext,
  type Plugin,
  type TokenNormalized,
  type TokenNormalizedSet,
} from '@terrazzo/parser';
import { COLOR_SPACE, tokenToColor } from '@terrazzo/token-tools';
import { to } from 'colorjs.io/fn';
import * as v from 'valibot';
import { createColorResolver } from './resolve.js';
import { COLOR_MIX_EXTENSION, ColorMixValueSchema } from './schema.js';

type RuleOptions = Record<string, unknown>;
type Rule = LintRule<string, RuleOptions>;
type RuleContext = Readonly<LintRuleContext<string, RuleOptions>>;
type LintRules = NonNullable<NonNullable<Config['lint']>['rules']>;
interface LintSupport {
  config: NonNullable<Plugin['config']>;
  rules: NonNullable<Plugin['lint']>;
}

const colorRules = {
  'core/valid-color': 'color-mix/valid-color',
  'core/colorspace': 'color-mix/colorspace',
  'core/max-gamut': 'color-mix/max-gamut',
  'a11y/min-contrast': 'color-mix/min-contrast',
} as const;

/** Extend the configured color rules to recipes, retaining Terrazzo's defaults. */
export function colorMixLintRules(rules: LintRules = {}): LintRules {
  const result: LintRules = {
    ...RECOMMENDED_CONFIG,
    'color-mix/valid-recipe': 'error',
    ...rules,
  };
  for (const [coreID, recipeID] of Object.entries(colorRules)) {
    if (!Object.hasOwn(rules, recipeID) && result[coreID] !== undefined)
      result[recipeID] = result[coreID];
  }
  // Contrast has one effective result: evaluating the fallback as well can reject
  // a pair that meets the requirement once its recipe is applied.
  if (Object.hasOwn(result, 'a11y/min-contrast'))
    result['a11y/min-contrast'] = 'off';
  return result;
}

function member(node: AnyNode | undefined, key: string): ValueNode | undefined {
  return node?.type === 'Object' ? getObjMember(node, key) : undefined;
}

function recipeNode(token: TokenNormalized): ValueNode {
  const extensions = member(token.source.node, '$extensions');
  return member(extensions, COLOR_MIX_EXTENSION) ?? token.source.node;
}

function hasRecipe(token: TokenNormalized): boolean {
  return (
    !!token.$extensions && Object.hasOwn(token.$extensions, COLOR_MIX_EXTENSION)
  );
}

const validRecipe: Rule = {
  meta: {
    docs: {
      description:
        'Validate structured color-mix recipes and their references.',
    },
  },
  defaultOptions: {},
  create({ tokens, report }) {
    const resolveColor = createColorResolver(tokens);
    for (const token of Object.values(tokens)) {
      if (!hasRecipe(token)) continue;
      const node = recipeNode(token);
      const filename = token.source.filename;
      const location = { node, ...(filename ? { filename } : {}) };
      if (token.$type !== 'color') {
        report({
          message: `${token.id}: Color-mix recipes require a color token.`,
          ...location,
        });
        continue;
      }
      const recipe = token.$extensions?.[COLOR_MIX_EXTENSION];
      const parsed = v.safeParse(ColorMixValueSchema, recipe);
      if (!parsed.success) {
        for (const issue of parsed.issues) {
          const path = v.getDotPath(issue);
          let issueNode = node;
          for (const segment of issue.path ?? []) {
            const next =
              issueNode.type === 'Array' && typeof segment.key === 'number'
                ? issueNode.elements[segment.key]?.value
                : typeof segment.key === 'string'
                  ? member(issueNode, segment.key)
                  : undefined;
            if (!next) break;
            issueNode = next;
          }
          report({
            message: `${token.id}${path ? `: ${path}` : ''}: ${issue.message}`,
            ...location,
            node: issueNode,
          });
        }
        continue;
      }
      try {
        resolveColor(token.id);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        report({ message, ...location });
      }
    }
  },
};

interface LintColor {
  owner: ColorTokenNormalized;
  value: ColorValueNormalized;
  node: ValueNode;
}

/** Give existing color rules their expected token shape and original AST value. */
function lintColor({ owner, value, node }: LintColor): ColorTokenNormalized {
  const source: ObjectNode = owner.source.node;
  const members = source.members.map((member) =>
    member.name.type === 'String' && member.name.value === '$value'
      ? { ...member, value: node }
      : member,
  );
  const wrapper: ObjectNode = { ...source, members, loc: node.loc };
  return {
    ...owner,
    $value: value,
    aliasOf: undefined,
    aliasChain: undefined,
    partialAliasOf: undefined,
    originalValue: { $type: 'color', $value: value },
    source: { ...owner.source, node: wrapper },
  };
}

function recipeColors(
  tokens: TokenNormalizedSet,
  coreID: string,
): TokenNormalizedSet {
  const result: TokenNormalizedSet = {};
  const resolveColor = createColorResolver(tokens);
  for (const token of Object.values(tokens)) {
    if (token.$type !== 'color' || !hasRecipe(token)) continue;
    const recipe = v.safeParse(
      ColorMixValueSchema,
      token.$extensions?.[COLOR_MIX_EXTENSION],
    );
    if (!recipe.success) continue; // The recipe rule reports structural errors.
    const node = recipeNode(token);
    const colors = member(node, 'colors');
    for (const [index, stop] of recipe.output.colors.entries()) {
      if (typeof stop.color === 'string') continue; // Referenced declarations are already linted.
      const entry =
        colors?.type === 'Array' ? colors.elements[index]?.value : undefined;
      const colorNode = member(entry, 'color') ?? node;
      const value = { ...stop.color, alpha: stop.color.alpha ?? 1 };
      const input = lintColor({ owner: token, value, node: colorNode });
      // Preserve the owner's ID for ignore globs; only the map key is synthetic.
      result[`${token.id}/input/${index}`] = input;
    }
    if (coreID === 'core/valid-color') continue;
    try {
      let value = resolveColor(token.id);
      if (coreID === 'core/colorspace') {
        // Check the declared interpolation space, not our internal OKLCH storage.
        const color = tokenToColor(value);
        const converted = to(color, COLOR_SPACE[recipe.output.colorSpace].id);
        value = {
          colorSpace: recipe.output.colorSpace,
          components: [...converted.coords],
          alpha: converted.alpha ?? 1,
        };
      }
      const computed = lintColor({ owner: token, value, node });
      result[`${token.id}/result`] = computed;
    } catch {
      // Failed references and cycles belong to valid-recipe, not a color policy.
    }
  }
  return result;
}

interface ContrastPalette {
  tokens: TokenNormalizedSet;
  invalid: Set<string>;
}

function contrastColors(tokens: TokenNormalizedSet): ContrastPalette {
  const result = { ...tokens };
  const invalid = new Set<string>();
  const resolveColor = createColorResolver(tokens);
  for (const token of Object.values(tokens)) {
    if (token.$type !== 'color') continue;
    try {
      const value = resolveColor(token.id);
      result[token.id] = { ...token, $value: value };
    } catch {
      // Never silently check a fallback in place of an invalid computed color.
      invalid.add(token.id);
    }
  }
  return { tokens: result, invalid };
}

export function createColorMixLint(): LintSupport {
  const delegates = new Map<string, Rule>();
  const rules: Record<string, Rule> = { 'color-mix/valid-recipe': validRecipe };
  for (const [coreID, recipeID] of Object.entries(colorRules)) {
    rules[recipeID] = {
      meta: { docs: { description: `Apply ${coreID} to color-mix recipes.` } },
      defaultOptions: {},
      async create(context: RuleContext) {
        const delegate = delegates.get(coreID);
        if (!delegate) throw new Error(`Terrazzo did not register ${coreID}.`);
        const options = {
          ...delegate.meta?.defaultOptions,
          ...delegate.defaultOptions,
          ...context.options,
        };
        let tokens: TokenNormalizedSet;
        let pairIndexes: number[] | undefined;
        if (coreID === 'a11y/min-contrast') {
          const palette = contrastColors(context.tokens);
          tokens = palette.tokens;
          if (Array.isArray(options.pairs)) {
            const pairs: unknown[] = [];
            pairIndexes = [];
            for (const [index, pair] of options.pairs.entries()) {
              const invalidPair =
                pair &&
                typeof pair === 'object' &&
                ((typeof pair.foreground === 'string' &&
                  palette.invalid.has(pair.foreground)) ||
                  (typeof pair.background === 'string' &&
                    palette.invalid.has(pair.background)));
              if (invalidPair) continue;
              pairs.push(pair);
              pairIndexes.push(index + 1);
            }
            options.pairs = pairs;
          }
        } else {
          tokens = recipeColors(context.tokens, coreID);
        }
        function report(descriptor: LintReportDescriptor<string>): void {
          const message =
            descriptor.message ??
            delegate?.meta?.messages?.[descriptor.messageId];
          if (!message) throw new Error(`Missing lint message from ${coreID}.`);
          const forwarded: LintReportDescriptor<string> = { message };
          if (descriptor.node) forwarded.node = descriptor.node;
          if (descriptor.filename) forwarded.filename = descriptor.filename;
          if (descriptor.data) forwarded.data = descriptor.data;
          const originalIndex =
            pairIndexes?.[Number(descriptor.data?.index) - 1];
          if (originalIndex !== undefined)
            forwarded.data = { ...descriptor.data, index: originalIndex };
          context.report(forwarded);
        }
        await delegate.create({ ...context, tokens, options, report });
      },
    };
  }
  return {
    config(config) {
      // Read rules through the public plugin API; do not import parser internals
      // or mutate the configured rules, plugins, or source tokens.
      delegates.clear();
      for (const plugin of config.plugins) {
        if (plugin.name === 'terrazzo-color-mix' || !plugin.lint) continue;
        const registered = plugin.lint();
        for (const coreID of Object.keys(colorRules)) {
          if (registered[coreID]) delegates.set(coreID, registered[coreID]);
        }
      }
    },
    rules: () => rules,
  };
}
