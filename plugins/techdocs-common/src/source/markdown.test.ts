/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { parseTechDocsMarkdown, parseTechDocsMdx } from './markdown';
import {
  selectTechDocsRenderer,
  techDocsSourceManifestSchema,
  TechDocsSourceManifest,
} from './types';

describe('source documentation', () => {
  it('shares headings and text while removing unsafe HTML and preserving supported syntax', () => {
    const result = parseTechDocsMarkdown(
      '# Hello\n\n# Hello\n\n<script>alert(1)</script><img src="javascript:alert(1)" onerror="alert(1)">\n\n<details><summary>Details</summary>Text</details>\n\n!!! note "Notice"\n    Useful\n\n=== "Tab"\n    Content\n',
    );
    expect(result.headings.map(h => h.id)).toEqual([
      'techdocs-hello',
      'techdocs-hello_1',
    ]);
    const serialized = JSON.stringify(result.tree);
    expect(serialized).not.toMatch(/onerror|javascript:|"tagName":"script"/);
    expect(serialized).toContain('details');
    expect(result.text).toContain('Useful');
    expect(result.text).toContain('Content');
    const table = parseTechDocsMarkdown(
      '| A | B |\n| - | - |\n| 1 | 2 |\n\n- [x] Done\n\n$E=mc^2$',
    );
    expect(JSON.stringify(table.tree)).toContain('"tagName":"table"');
    expect(JSON.stringify(table.tree)).toContain('math-inline');
    const explicit = parseTechDocsMarkdown(
      '<h2 id="custom">Heading</h2>\n\n[Go](#custom)\n\nFootnote[^1]\n\n[^1]: Detail',
    );
    expect(explicit.headings[0].id).toBe('techdocs-custom');
    expect(JSON.stringify(explicit.tree)).toContain(
      'user-content-user-content-fn-1',
    );
    expect(JSON.stringify(explicit.tree)).toContain('"href":"#custom"');
  });
  it('preserves callout kinds, disclosure state and safe inline presentation without enabling author styles', () => {
    const result = parseTechDocsMarkdown(
      [
        '!!! warning "Watch out"',
        '    Be careful.',
        '',
        '??? note "Closed"',
        '    Hidden by default.',
        '',
        '???+ tip "Open"',
        '    Visible by default.',
        '',
        'Great :thumbsup: `:heart:`',
        '',
        '![Small](small.png){: style="width: 100px" }',
        '',
        '![Unsafe](unsafe.png){: style="width: 100px; position: fixed" }',
        '',
        '[Download](file.txt){: download }',
      ].join('\n'),
    );
    const nodes = result.tree.children!;
    const callout = nodes.find(node => node.tagName === 'aside')!;
    expect(callout.properties?.className).toEqual(['techdocs-warning']);
    const details = nodes.filter(node => node.tagName === 'details');
    expect(details).toHaveLength(2);
    expect(details[0].properties?.open).toBeUndefined();
    expect(details[1].properties?.open).toBe(true);
    expect(details[0].children?.[0].tagName).toBe('summary');
    expect(result.text).toContain('👍');
    expect(result.text).toContain(':heart:');
    const serialized = JSON.stringify(result.tree);
    expect(serialized).toContain('"width":100');
    expect(serialized).not.toContain('"style":');
    expect(result.text).not.toContain('{: download }');
    expect(result.text).toContain('position: fixed');
  });
  it('extracts declarative MDX without executing code and preserves links and image data', () => {
    const source = [
      'import Danger from "./danger.js"',
      '',
      '# Hello *world*',
      '',
      '# Hello world',
      '',
      '<Admonition type="warning" title="Careful">Useful</Admonition>',
      '',
      '<Tabs><TabItem label="First">Tab text</TabItem></Tabs>',
      '',
      '[Guide](guide.mdx) ![Logo](logo.png)',
      '',
      '<a href="guide.mdx" title="Go">JSX link</a>',
      '',
      '<a href="javascript:alert(1)" onClick={danger()}>Unsafe</a>',
      '',
      '<img src="image.png" alt="JSX logo" />',
      '',
      '{globalThis.shouldNeverRun = true}',
      '',
      '<script>danger()</script>',
      '',
      '```js',
      'const answer = 42',
      '```',
      '',
      '```mermaid',
      'graph LR; A-->B',
      '```',
    ].join('\n');
    const result = parseTechDocsMdx(source);
    expect(result.headings).toEqual(
      parseTechDocsMarkdown('# Hello *world*\n\n# Hello world').headings,
    );
    expect(result.title).toBe('Hello world');
    for (const text of [
      'Careful',
      'Useful',
      'First',
      'Tab text',
      'const answer = 42',
      'graph LR; A-->B',
    ])
      expect(result.text).toContain(text);
    const tree = JSON.stringify(result.tree);
    expect(tree).toContain('"href":"guide.mdx"');
    expect(tree).toContain('"techdocs-tab"');
    expect(tree).toContain('"techdocs-warning"');
    expect(tree).not.toMatch(/javascript:|onClick/);
    expect(tree).toContain('"src":"logo.png"');
    expect(tree).toContain('"src":"image.png"');
    expect(tree).toContain('JSX logo');
    expect(tree).not.toMatch(
      /shouldNeverRun|danger\.js|danger\(\)|"tagName":"script"/,
    );
    expect(() => parseTechDocsMdx('a'.repeat(1_000_001))).toThrow('limit');
  });

  it('preserves literal JSX image widths with Markdown parity and ignores expressions', () => {
    type Node = ReturnType<typeof parseTechDocsMdx>['tree'];
    const getImage = (node: Node): Node | undefined => {
      if (node.tagName === 'img') return node;
      return node.children?.map(getImage).find(Boolean);
    };
    const stripPosition = (value: unknown) =>
      JSON.parse(
        JSON.stringify(value, (key, item) =>
          key === 'position' ? undefined : item,
        ),
      );
    const raw = getImage(
      parseTechDocsMarkdown(
        '<img src="image.png" alt="Logo" title="Photo" width="20">',
      ).tree,
    );
    const jsx = getImage(
      parseTechDocsMdx(
        '<img src="image.png" alt="Logo" title="Photo" width="20" />',
      ).tree,
    );
    expect(raw?.properties?.width).toBe(20);
    expect(stripPosition(jsx)).toEqual(stripPosition(raw));
    const expression = getImage(
      parseTechDocsMdx('<img src="image.png" width={20} />').tree,
    );
    expect(expression?.properties?.width).toBeUndefined();
    expect(expression?.tagName).toBe('img');
  });

  it('renders JSX headings with the same tree and IDs as Markdown headings', () => {
    const stripPositions = (value: unknown) =>
      JSON.parse(
        JSON.stringify(value, (key, item) =>
          key === 'position' ? undefined : item,
        ),
      );
    const markdown = parseTechDocsMarkdown('## Hello *world*');
    for (const source of [
      '<h2>Hello <em>world</em></h2>',
      '<h2>\nHello *world*\n</h2>',
    ]) {
      const mdx = parseTechDocsMdx(source);
      expect(mdx.headings).toEqual(markdown.headings);
      expect(stripPositions(mdx.tree)).toEqual(stripPositions(markdown.tree));
    }
    const mixed = parseTechDocsMdx('Before <h2>Title</h2> after');
    expect(
      mixed.tree.children
        ?.filter(n => n.type === 'element')
        .map(n => n.tagName),
    ).toEqual(['p', 'h2', 'p']);
    expect(mixed.text.replace(/\s+/g, ' ')).toContain('Before Title after');
  });

  it('defaults old manifest pages to Markdown and rejects unknown formats', () => {
    const value = {
      version: 1,
      available: true,
      legacy: true,
      optedIn: false,
      title: 'Docs',
      pages: [
        {
          path: 'index.md',
          route: '',
          title: 'Home',
          file: `_techdocs/source/files/${'a'.repeat(64)}.json`,
        },
      ],
      assets: [],
      nav: [],
      diagnostics: [],
    };
    expect(techDocsSourceManifestSchema.parse(value).pages[0].format).toBe(
      'markdown',
    );
    expect(
      techDocsSourceManifestSchema.safeParse({
        ...value,
        pages: [{ ...value.pages[0], format: 'html' }],
      }).success,
    ).toBe(false);
    expect(
      techDocsSourceManifestSchema.safeParse({ ...value, nav: 'invalid' })
        .success,
    ).toBe(false);
    let nav: unknown = [];
    for (let i = 0; i < 32; i++) nav = [{ title: 'Nested', children: nav }];
    expect(
      techDocsSourceManifestSchema.safeParse({ ...value, nav }).success,
    ).toBe(false);
  });

  it('enforces rollout policy and strict source behavior', () => {
    const manifest = {
      available: true,
      legacy: true,
      optedIn: false,
    } as TechDocsSourceManifest;
    expect(selectTechDocsRenderer('legacy', manifest)).toBe('legacy');
    expect(selectTechDocsRenderer('legacy', manifest, 'source')).toBe('source');
    expect(selectTechDocsRenderer('opt-in', manifest)).toBe('legacy');
    expect(
      selectTechDocsRenderer('opt-in', { ...manifest, optedIn: true }),
    ).toBe('source');
    expect(selectTechDocsRenderer('prefer-source', manifest)).toBe('source');
    expect(selectTechDocsRenderer('prefer-source')).toBe('legacy');
    expect(selectTechDocsRenderer('source', manifest, 'legacy')).toBe('source');
    expect(selectTechDocsRenderer('source')).toBe('source');
    expect(() => parseTechDocsMarkdown('a'.repeat(1_000_001))).toThrow('limit');
  });
});
