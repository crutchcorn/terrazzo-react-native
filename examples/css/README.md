# CSS token example

Generate CSS custom properties from the same structured color-mix recipes used
by the React Native plugin. This example uses the official `@terrazzo/plugin-css`
with the `terrazzo-color-mix/css` transform hook.

After [workspace setup](../../CONTRIBUTING.md), run from the repository root:

```sh
pnpm exec nx build css-example
```

This builds the package and generates `dist/tokens.css` and
`dist/tokens.live.css` in this example. Import
that file into your application's CSS, then use the generated variables:

```css
.card {
  color: var(--color-ink);
  background-image: linear-gradient(180deg, var(--gradient-surface));
  border: var(--border-card);
  box-shadow: var(--shadow-card);
  padding: var(--space-inset);
}
```

The example demonstrates a weighted OKLCH tint, channel adjustments, a chained
shadow color with alpha, and ordinary aliases. Borders, shadows, and gradients
retain CSS variable references to the computed colors. The generated file is
ignored by Git and rebuilt by Nx.

The CSS plugin emits gradient tokens as a list of stops; wrap that variable in
`linear-gradient(...)` to choose the direction in application CSS.

`dist/tokens.live.css` comes from `terrazzo.live.config.ts`, which uses
`liveColorMixCSS`: each recipe is a CSS expression over the variables it
references, such as
`color-mix(in oklch, var(--color-brand) 15%, var(--color-surface) 85%)`, so
overriding `--color-brand` on an element recolors the tint, border, and shadow
inside it. Use it when a page changes token inputs at runtime.

`terrazzo.config.ts` registers the producer for shared transforms and lint rules,
then configures `css({ transform: colorMixCSS })`. Recipe lint settings are explicit,
including gamut and computed contrast checks. With CSS `permutations`, the
adapter evaluates each resolver context separately; alternate legacy modes are
rejected.
