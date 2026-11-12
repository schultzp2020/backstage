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
MDX engine is selected for an entity and static output is required; source-only
publishing is the exception, see [Source publishing](#source-publishing).
MkDocs and other engines are unaffected by installing the module.

- TechDocs renders static HTML at build time, with a navigation sidebar,
  heading anchors and previous/next links, and writes the site stylesheet
  next to it.
- TechDocs writes a search index in the format the TechDocs search collator
  reads, so search works without changes.
- MkDocs plugins, `theme` settings and the rest of the `mkdocs.yml` keys have
  no effect. Components come from the engine, not from a plugin.

## Source publishing

The engine participates in `techdocs.migration.publishing` (see
[Markdown source rendering](./markdown-source.md)):

- `legacy` (the default): static HTML, as described above.
- `dual`: static HTML plus a source publication of the `.md` and `.mdx` pages.
- `source`: only a source publication; no static HTML is built, and the
  TechDocs source reader renders the pages.

In `source` mode, and for the source half of `dual` mode:

- `.mdx` pages render in the reader with the built-in component set:
  `Admonition` and `TabItem` JSX with literal attributes, fenced code blocks
  with highlighting, and Mermaid diagrams rendered natively — the code-block
  caveat in [Mermaid diagrams](#mermaid-diagrams) does not apply.
- Rendering is declarative only. MDX expressions, `import` and `export`
  statements are unsupported and ignored: they take no part in rendering or
  search indexing, and pages containing imports or exports produce a build
  diagnostic. No repository code executes, `mdx.components.js` is not loaded,
  and `allowRepoComponents` has no effect; enabling it logs a warning.
- `techdocs.generator.runIn: docker` is allowed, because no static build runs.
  In `dual` mode the static build still runs, so `local` remains required
  there.

## Mermaid diagrams

A `mermaid` fenced block keeps the diagram source as text in the generated
page. The TechDocs reader strips scripts from published HTML, so diagrams
appear as code blocks in Backstage. A separate reader addon will render them.
In source publishing mode the reader renders Mermaid diagrams natively
instead; see [Source publishing](#source-publishing).

## Preview locally with the CLI

The [TechDocs CLI](./cli.md) supports the MDX engine for generation:
`techdocs-cli generate --engine mdx` builds an entity whose docs use MDX, and
entity annotations that name `mdx` are picked up automatically. The engine
runs in the CLI's own Node process, so no binary or Docker image is needed.
For preview, `techdocs-cli serve --publishing source` (or `dual`) renders
`.mdx` pages in the source reader, because source preview uses the built-in
source generator rather than the selected engine. The CLI has no HTML dev
server for the MDX engine; to preview static HTML output, use a local
backend.
