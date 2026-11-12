---
'@backstage/plugin-techdocs-backend-module-mdx': minor
---

New module that adds an experimental MDX documentation engine to TechDocs. Opt entities in with the `backstage.io/techdocs-engine: mdx` annotation, or set `techdocs.generator.defaultEngine: mdx`. Pages can mix Markdown with built-in JSX components for admonitions and content tabs, and repository-authored components stay disabled until you set `techdocs.generator.mdx.allowRepoComponents`. See [MDX Engine](https://backstage.io/docs/features/techdocs/engines-mdx) for setup and configuration.
