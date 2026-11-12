# @internal/techdocs-mdx

Internal TechDocs generator used by the MDX backend module. This package is not published.

The generator reads `mkdocs.yml` for `site_name`, `docs_dir`, and `nav`. Both `.md` and `.mdx` files use MDX syntax. If `nav` is omitted, the generator discovers Markdown files in the docs directory. Pages may use the built-in components:

```mdx
<Admonition type="warning" title="Caution">
  Check the result.
</Admonition>

<Tabs>
  <TabItem label="First">First option</TabItem>
  <TabItem label="Second">Second option</TabItem>
</Tabs>
```

Admonition types are `note`, `info`, `tip`, `warning`, and `danger`. MkDocs Material's `!!!` and tabbed syntax are not converted; migrate them to JSX. Fenced code blocks use highlight.js, which provides server-side highlighting without an additional build step.

A `mermaid` fence emits `<pre class="mermaid">` containing the diagram source as text. The bundled Mermaid script renders diagrams in standalone HTML. The TechDocs reader strips scripts, so diagrams appear as code blocks until the follow-up reader addon ships.

By default, expressions (`{...}`), imports, exports, and repository components are disabled; JSX with literal attributes is supported. Setting `techdocs.generator.mdx.allowRepoComponents: true` permits all of them. **Only enable it for trusted documentation:** these features execute repository-authored JavaScript on the build host, with access to its environment and credentials. The optional `mdx.components.js` in the input root must export a name-to-React-component mapping; it is ignored with a warning when the flag is disabled. Trusted builds copy the input to a unique sibling directory before loading repository code. If the parent is not writable, the generator falls back to the system temporary directory and logs a warning; in that case, bare imports from repository components may not resolve.

Authored Markdown and JSX `<script>` elements are omitted, and `javascript:` and `data:` anchor links are neutralized in generated output. The TechDocs reader additionally sanitizes HTML with DOMPurify. These measures do not sandbox opted-in repository components.

With `techdocs.migration.publishing: source`, the generator publishes source without running repository code; `allowRepoComponents` has no effect and produces a warning when enabled. With `dual`, the source snapshot is captured before the static build, which retains the normal trust settings. The source parser discards imports, exports, expressions, and scripts. It recognizes `Admonition` (`title` and `type`), `Tabs`, `TabItem` (`label`), JSX links (`href` and `title`), images (`src`, `alt`, `title`, and `width`), and basic HTML text, heading, list, and disclosure elements. Attribute expressions are ignored. Other components contribute only their children; they are not executed. The reader supports these source artifacts when MDX source rendering is enabled.

The output includes a MkDocs-compatible `search/search_index.json` for the TechDocs search collator.
