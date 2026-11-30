# Expo Go example

This example uses generated Terrazzo tokens directly in React Native's
`StyleSheet.create`. It runs on Expo Go for iOS and Android, with a web preview
using the same screen.

After [workspace setup](../../CONTRIBUTING.md), run `pnpm dev` from the repository
root and scan the QR code in Expo Go. Use `pnpm dev:web` for a browser preview.

Edit `tokens.json` and run `pnpm tokens` from the root to regenerate the module.
The screen demonstrates an OKLCH accent converted to sRGB, rem spacing,
typography with aliases and line-height multipliers, solid and dashed borders,
layered outset shadows, an inset shadow, and a gradient. The token module is
generated before development or builds and is not committed.

`terrazzo.config.ts` registers `colorMix()` before `reactNative()`. The border,
tint, and shadow colors are normal color tokens with structured recipes in
`$extensions["terrazzo-color-mix"]` for interpolation and OKLCH adjustments. Their
`$value` fields supply valid fallbacks; the tint falls back to the surface color.
`pnpm tokens` runs the ordinary Terrazzo CLI with no parser patch or separate
preparation step. See the [mix schema and examples](../../packages/terrazzo-color-mix/README.md).

The configuration uses `colorMixLintRules()` to validate recipes, require sRGB
inputs and results through `core/max-gamut`, and check ink-on-tint contrast using
the computed tint. Run `pnpm --filter expo-example exec tz lint` after building
the packages, or use `pnpm tokens` to lint and regenerate together.

The example targets Expo SDK 58 / React Native 0.88. The shadow demo requires
Android 9+ for outset shadows and Android 10+ for inset shadows. Font availability
is handled by the app's platform-specific system-font selection.
