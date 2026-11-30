# Dependency patches

## @terrazzo/parser 2.11.0: custom color-type compatibility

[Patch](@terrazzo__parser@2.11.0.patch) ·
[upstream plugin API](https://terrazzo.app/docs/reference/plugin-api/) ·
[upstream source](https://github.com/terrazzoapp/terrazzo/blob/main/packages/parser/src/parse/token.ts)

Terrazzo accepts standalone unknown token types, but its alias validator rejects
`$type: "color-mix"` wherever a `color` is expected. This happens before plugin
transform hooks, preventing a producer plugin from supplying the computed color
for borders, shadows, gradients, or explicitly typed color aliases.

This patch adds `Plugin.tokenTypes?: Record<string, string>`. A producer registers
`tokenTypes: { 'color-mix': 'color' }` to declare alias compatibility. The parser
follows these declarations with cycle detection. Existing built-in types cannot
be widened into unrelated built-in types. No core validation rules are disabled;
the producer owns validation of its custom value schema and publishes the actual
computed value during the standard transform hook.

The patch changes the distributed JavaScript and TypeScript declarations. It does
not change the source token's type or evaluate mixes inside the parser. pnpm
applies it automatically through `pnpm-workspace.yaml`; the lockfile records its
hash. Published consumers must also apply the patch until upstream provides this
capability. A dependency package cannot activate a consumer's pnpm patch itself.

No upstream issue or pull request is known for this registration API. None has
been published by this project. Remove the patch after upgrading to an upstream
release with equivalent type registration and verifying custom mix references in
all three composite types, ordinary color aliases, and rejection of incompatible
built-in aliases without the patch.

To refresh, use `pnpm patch @terrazzo/parser@2.11.0`, edit the extracted package,
then run the printed `pnpm patch-commit` command. Review the resulting diff and
lockfile, and run `pnpm check`. The color-mix and React Native integration tests
exercise the patch and the boundaries it must preserve.
