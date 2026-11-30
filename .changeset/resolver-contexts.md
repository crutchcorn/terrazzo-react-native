---
'terrazzo-color-mix': minor
'terrazzo-react-native': minor
---

Support resolver contexts. The color-mix producer publishes computed colors for every resolver permutation, and `colorMixCSS` evaluates recipes per context with the CSS plugin's `permutations` option (legacy alternate modes remain rejected). `reactNative({ contexts })` also exports a `contexts` object holding, for each named resolver input, the tokens whose values differ between contexts.
