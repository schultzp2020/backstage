# @backstage/plugin-techdocs-backend-module-mdx

A module for the TechDocs backend that adds an MDX documentation engine alongside MkDocs.

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-techdocs-backend'));
backend.add(import('@backstage/plugin-techdocs-backend-module-mdx'));
```

See [MDX Engine](https://backstage.io/docs/features/techdocs/engines-mdx) for setup, configuration and how builds differ from MkDocs.
