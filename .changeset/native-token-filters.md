---
'terrazzo-react-native': minor
---

Add `include` and `exclude` token ID globs and `unsupported: 'skip'`, so a shared token source can carry tokens the native output doesn't need (such as durations and easings) without removing them from other plugins' output.
