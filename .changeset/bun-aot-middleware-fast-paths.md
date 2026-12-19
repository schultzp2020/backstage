---
'@backstage/backend-defaults': minor
---

Added opt-in fast paths for CORS, compression, and request logging, along with a faster JSON serialization mode for incoming request logs. The new options are disabled by default and preserve the existing behavior unless explicitly enabled.
