---
'terrazzo-color-mix': minor
---

Add recipe linting through Terrazzo's plugin API with explicitly configured
`color-mix/*` rules.
Validate recipe structure and references before transformation, and reuse
Terrazzo's color validity, colorspace, gamut, and contrast rules for recipe inputs
and computed colors. Support independent rule severities, options, and ignore globs.
