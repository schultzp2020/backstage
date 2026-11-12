---
'@backstage/plugin-techdocs': minor
---

Added an experimental browser-rendered Markdown reader with controlled HTML, diagrams, math, navigation, and table of contents. It also renders `.mdx` pages declaratively, with admonitions, tabs, highlighted code, and Mermaid diagrams from literal JSX attributes; expressions and imports are ignored, so no repository code runs in the reader. Configurable migration policies and a URL-backed preview switch allow comparing source and HTML publications without changing repository opt-in state.
