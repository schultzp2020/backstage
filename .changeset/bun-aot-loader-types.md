---
'@backstage/backend-dynamic-feature-service': patch
---

Tightened the internal Node.js module loader types used by the CommonJS dynamic plugin loader, and made its path resolution work with older installed `@backstage/cli-common` versions and ES module loading.
