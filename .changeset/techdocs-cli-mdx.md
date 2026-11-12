---
'@techdocs/cli': minor
---

Add MDX engine support to `generate` via `--engine mdx` (or the `backstage.io/techdocs-engine` annotation in `catalog-info.yaml`). The engine runs in the CLI's own Node process, so no engine binary or Docker image is needed. `serve --publishing source` (or `dual`) previews `.mdx` pages in the source reader; the HTML preview server is not available for this engine.
