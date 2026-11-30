---
'terrazzo-color-mix': minor
---

Add `liveColorMixCSS` to `terrazzo-color-mix/css`. It writes each recipe as a CSS expression over the custom properties it references (`oklch()`, `color-mix()`, or relative color syntax), so the browser recomputes the color wherever a page overrides an input. `ColorMixInput` types an inline recipe color.
