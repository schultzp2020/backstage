# @backstage/plugin-techdocs-backend-module-mdx

A module for the TechDocs backend that adds an MDX documentation engine alongside MkDocs.

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-techdocs-backend'));
backend.add(import('@backstage/plugin-techdocs-backend-module-mdx'));
```

See [MDX Engine](https://backstage.io/docs/features/techdocs/engines-mdx) for setup, configuration and how builds differ from MkDocs.

The engine also participates in `techdocs.migration.publishing`: in `dual` and
`source` modes it publishes `.md` and `.mdx` pages as source, rendered by the
TechDocs source reader with the built-in component set from literal JSX
attributes. Source rendering is declarative only — expressions and imports
are ignored and no repository code executes — so `allowRepoComponents` has no
effect there (it logs a warning), and `runIn: docker` is allowed in
source-only mode because no static build runs. See
[Source publishing](https://backstage.io/docs/features/techdocs/engines-mdx#source-publishing)
for details.
