---
id: engines-mdx
title: MDX Engine
description: Build TechDocs sites with MDX using the techdocs-backend-module-mdx module
---

:::note Experimental

The MDX engine is new and may change in minor releases. MkDocs remains the
default engine.

:::

The MDX engine compiles documentation with [MDX](https://mdxjs.com), so pages
can mix Markdown with JSX components. It reads the same `mkdocs.yml` and
`docs/` folder as MkDocs, so existing TechDocs projects can switch engines
without restructuring. See [Documentation Engines](./engines.md) for how
TechDocs picks an engine.

## Install the module

Add the module to your backend:

```bash title="From your Backstage root directory"
yarn --cwd packages/backend add @backstage/plugin-techdocs-backend-module-mdx
```

```ts title="packages/backend/src/index.ts"
backend.add(import('@backstage/plugin-techdocs-backend'));
/* highlight-add-next-line */
backend.add(import('@backstage/plugin-techdocs-backend-module-mdx'));
```

## Use MDX for an entity

Annotate the entity:

```yaml title="catalog-info.yaml"
metadata:
  annotations:
    backstage.io/techdocs-ref: dir:.
    # highlight-add-next-line
    backstage.io/techdocs-engine: mdx
```

Or make MDX the default for every entity without an annotation:

```yaml title="app-config.yaml"
techdocs:
  generator:
    defaultEngine: mdx
```

Entities annotated with `backstage.io/techdocs-engine: mkdocs` keep using
MkDocs either way.

## Write MDX pages

`.md` and `.mdx` files go through the same pipeline; plain Markdown is valid
MDX, so you can keep both extensions in one site. The engine reads `site_name`,
`docs_dir` and `nav` from `mkdocs.yml` and ignores the MkDocs-specific keys. If
you omit `nav`, it discovers `.md` and `.mdx` files under `docs_dir`.

The engine provides these components:

```mdx title="docs/index.md"
<Admonition type="warning" title="Caution">
  Check the result.
</Admonition>

<Tabs>
  <TabItem label="First">First option</TabItem>
  <TabItem label="Second">Second option</TabItem>
</Tabs>
```

`Admonition` accepts the types `note`, `info`, `tip`, `warning` and `danger`,
plus an optional `title`. Fenced code blocks are highlighted at build time.
A `mermaid` fenced block becomes a diagram placeholder, see
[Mermaid diagrams](#mermaid-diagrams).

### Migrating from MkDocs Material syntax

The engine does not convert MkDocs Material shorthand. Write admonitions and
content tabs as JSX as shown above. `!!! note` blocks and `=== "Tab"` sections
render as plain paragraphs and text.

## Configuration

```yaml title="app-config.yaml"
techdocs:
  generator:
    mdx:
      allowRepoComponents: false
```

### Repository code

`techdocs.generator.mdx.allowRepoComponents`

(Optional) Defaults to `false`. MDX can execute code that lives in the
documentation repository: expressions such as `{new Date().toISOString()}`,
`import` and `export` statements, and a component mapping exported from
`mdx.components.js` in the input root, next to `mkdocs.yml`. With the flag
disabled, the build rejects expressions and imports with an error that names
this setting, and ignores `mdx.components.js` with a warning. JSX with literal
attributes keeps working.

:::danger Executes repository code on the build host

Setting `allowRepoComponents: true` runs repository-authored JavaScript during
the build, with access to the environment and credentials of the TechDocs
backend process. Only enable it for documentation sources you trust and
control.

:::

With the flag enabled, each build copies the input directory to a unique
sibling directory, loads repository code and compiles from that copy, then
removes it. This keeps rebuilds from reusing cached modules after you edit
`mdx.components.js`. If the parent directory is not writable, the build falls
back to the system temporary directory and logs a warning; in that case, bare
imports from repository components may not resolve.

### Other settings

These generator settings also apply to MDX builds:

- `techdocs.generator.runIn` (see below)
- `techdocs.generator.mkdocs.legacyCopyReadmeMdToIndexMd`
- `techdocs.generator.mkdocs.dangerouslyAllowAdditionalKeys` and
  `dangerouslyAllowAdditionalPlugins`

MDX builds sanitize `mkdocs.yml` with the same allowlist as MkDocs, so the
`dangerouslyAllow*` settings apply to both engines.

## How builds differ from MkDocs

MDX builds run in the backend's own Node process, so `dockerImage`, `pullImage`
and `pullOptions` do not apply. The engine defaults to `local` when
`techdocs.generator.runIn` is unset. If you set it to anything else, including
`docker`, the backend logs a warning at startup and the build fails when the
MDX engine is selected for an entity; MkDocs and other engines are unaffected
by installing the module.

- TechDocs renders static HTML at build time, with a navigation sidebar,
  heading anchors and previous/next links, and writes the site stylesheet
  next to it.
- TechDocs writes a search index in the format the TechDocs search collator
  reads, so search works without changes.
- MkDocs plugins, `theme` settings and the rest of the `mkdocs.yml` keys have
  no effect. Components come from the engine, not from a plugin.

## Mermaid diagrams

A `mermaid` fenced block keeps the diagram source as text in the generated
page. The TechDocs reader strips scripts from published HTML, so diagrams
appear as code blocks in Backstage. A separate reader addon will render them.

## Preview locally with the CLI

The [TechDocs CLI](./cli.md) does not support the MDX engine yet. Entity
annotations that name `mdx` fail in `techdocs-cli generate` and
`techdocs-cli serve` with a list of the engines the CLI supports. Use a local
backend to preview MDX sites until the CLI catches up.
