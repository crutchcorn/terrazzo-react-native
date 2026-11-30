# Expo Go example

This example uses generated Terrazzo tokens directly in React Native's
`StyleSheet.create`. It runs on Expo Go for iOS and Android, with a web preview
using the same screen.

After [workspace setup](../../CONTRIBUTING.md), run `pnpm dev` from the repository
root and scan the QR code in Expo Go. Use `pnpm dev:web` for a browser preview.

Edit `tokens.json` and run `pnpm tokens` from the root to regenerate the module.
The screen demonstrates colors, aliased spacing, corner radius, font sizes, and
opacity. The token module is generated before development or builds and is not
committed.
