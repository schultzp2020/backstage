---
'@backstage/backend-dynamic-feature-service': minor
---

Added a `moduleLoaderClass` option for constructing dynamic plugin loaders without exposing a mutable loader instance, tightened the internal Node.js module loader types, and made path resolution work with older installed `@backstage/cli-common` versions and ES module loading.
