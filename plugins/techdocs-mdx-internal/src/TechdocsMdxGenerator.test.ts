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

import {
  createMockDirectory,
  mockServices,
} from '@backstage/backend-test-utils';
import { ConfigReader } from '@backstage/config';
import fs from 'fs-extra';
import { PassThrough } from 'node:stream';
import { TechdocsMdxGenerator } from './TechdocsMdxGenerator';

describe('TechdocsMdxGenerator', () => {
  const dir = createMockDirectory();
  const logger = mockServices.logger.mock();
  afterEach(() => {
    dir.clear();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  function generator(config: object = {}) {
    return TechdocsMdxGenerator.fromConfig(
      new ConfigReader({ techdocs: { generator: config } }),
      { logger },
    );
  }
  function publishingGenerator(publishing: string, config: object = {}) {
    return TechdocsMdxGenerator.fromConfig(
      new ConfigReader({
        techdocs: { generator: config, migration: { publishing } },
      }),
      { logger },
    );
  }
  function options() {
    return {
      inputDir: dir.resolve('input'),
      outputDir: dir.resolve('output'),
      logger: logger as any,
      etag: 'revision',
    };
  }

  it('generates a complete site with navigation, components and assets', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml':
          'site_name: Example\nnav:\n  - Home: index.md\n  - Guides:\n      - Guide: guides/start.mdx\n      - External: https://example.org\n',
        docs: {
          'index.md':
            '# Hello *World*\n\n# Hello World\n\n[Guide](guides/start.mdx)\n\n![Logo](img/logo.svg)\n\n<Admonition type="warning" title="Careful">Text</Admonition>\n\n<Tabs>\n<TabItem label="One">First</TabItem>\n<TabItem label="Two">Second</TabItem>\n</Tabs>\n\n```js\nconst answer = 42;\n```\n\n```mermaid\ngraph LR; A-->B\n```\n',
          guides: {
            'start.mdx':
              '# Guide\n\n[Home](../index.md)\n\n![Logo](../img/logo.svg)',
          },
          img: { 'logo.svg': '<svg></svg>' },
        },
      },
    } as any);
    await generator().run(options());
    const home = await fs.readFile(dir.resolve('output/index.html'), 'utf8');
    const guide = await fs.readFile(
      dir.resolve('output/guides/start/index.html'),
      'utf8',
    );
    expect(home).toContain('id="hello-world"');
    expect(home).toContain('id="hello-world-1"');
    expect(home).toContain('class="admonition warning"');
    expect(home).toContain('class="tab-content"');
    expect(home).toContain('hljs-keyword');
    expect(home).toContain('class="mermaid"');
    expect(home).toContain('href="guides/start/"');
    expect(home).not.toContain('guides/start/index.html');
    expect(guide).toContain('href="../../"');
    expect(home).toContain('Next: Guide');
    expect(home).toContain('class="nav-group"');
    expect(home).toContain('href="https://example.org"');
    expect(guide).toContain('Previous: Home');
    expect(guide).toContain('../../img/logo.svg');
    expect(await fs.readFile(dir.resolve('output/img/logo.svg'), 'utf8')).toBe(
      '<svg></svg>',
    );
    expect(await fs.pathExists(dir.resolve('output/mermaid.min.js'))).toBe(
      true,
    );
    expect(await fs.pathExists(dir.resolve('output/techdocs-mdx.css'))).toBe(
      true,
    );
    expect(
      await fs.readJson(dir.resolve('output/techdocs_metadata.json')),
    ).toEqual(expect.objectContaining({ etag: 'revision', engine: 'mdx' }));
    const { docs } = await fs.readJson(
      dir.resolve('output/search/search_index.json'),
    );
    expect(docs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: 'Home',
          location: '',
          text: expect.stringContaining('Logo'),
        }),
        expect.objectContaining({
          title: 'Hello World',
          location: '#hello-world',
        }),
        expect.objectContaining({
          title: 'Hello World',
          location: '#hello-world-1',
        }),
        expect.objectContaining({
          title: 'Guide',
          location: 'guides/start/',
          text: expect.stringContaining('Logo'),
        }),
        expect.objectContaining({
          title: 'Guide',
          location: 'guides/start/#guide',
        }),
      ]),
    );
    expect(
      docs.every(
        (doc: any) =>
          typeof doc.title === 'string' &&
          typeof doc.text === 'string' &&
          typeof doc.location === 'string' &&
          !doc.text.includes('<'),
      ),
    ).toBe(true);
  });

  it('warns at initialization and rejects non-local config only when generating MDX', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Test\n',
        docs: { 'index.md': '# Hello' },
      },
    } as any);
    const local = generator({ runIn: 'local' });
    const defaults = generator();
    expect(logger.warn).not.toHaveBeenCalled();
    await local.run(options());
    await defaults.run(options());
    expect(
      await fs.readFile(dir.resolve('output/index.html'), 'utf8'),
    ).toContain('Hello');
    expect(logger.warn).not.toHaveBeenCalled();

    const docker = generator({ runIn: 'docker' });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/techdocs\.generator\.runIn.*mdx.*builds.*fail/i),
    );
    await expect(docker.run(options())).rejects.toThrow(
      /techdocs\.generator\.runIn.*mdx.*local/i,
    );
    expect(
      await fs.readFile(dir.resolve('output/index.html'), 'utf8'),
    ).toContain('Hello');
    const invalid = generator({ runIn: 'invalid' });
    await expect(invalid.run(options())).rejects.toThrow(
      /techdocs\.generator\.runIn.*mdx.*local/i,
    );
  });

  it('publishes source only without evaluating repository code and records metadata', async () => {
    const mdx =
      'import Thing from "./missing.js"\n\n# Source\n\n{globalThis.shouldNeverRun = true}\n\n<Admonition title="Note">Text</Admonition>';
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Source\n',
        'mdx.components.js': 'throw new Error("must not execute");',
        docs: { 'index.mdx': mdx },
      },
      output: { 'index.html': 'old', 'techdocs-mdx.css': 'old' },
    } as any);
    await publishingGenerator('source', {
      runIn: 'docker',
      mdx: { allowRepoComponents: true },
    }).run(options());
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/allowRepoComponents.*source/i),
    );
    const manifest = await fs.readJson(
      dir.resolve('output/_techdocs/source/manifest.json'),
    );
    expect(manifest).toMatchObject({
      legacy: false,
      pages: [{ path: 'index.mdx', format: 'mdx' }],
    });
    expect(
      await fs.readJson(dir.resolve(`output/${manifest.pages[0].file}`)),
    ).toEqual({ markdown: mdx });
    expect(
      await fs.readJson(dir.resolve('output/techdocs_metadata.json')),
    ).toMatchObject({
      source: true,
      publishingMode: 'source',
      etag: 'revision',
    });
    expect(await fs.pathExists(dir.resolve('output/index.html'))).toBe(false);
    expect(await fs.pathExists(dir.resolve('output/techdocs-mdx.css'))).toBe(
      false,
    );
    expect(
      (await fs.readJson(dir.resolve('output/search/search_index.json')))
        .docs[0].text,
    ).toContain('Note');
  });

  it('captures dual source before legacy preprocessing and preserves static output and metadata', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Dual\n',
        'README.md': '# Legacy copied from README',
        docs: { 'guide.mdx': '# Guide' },
      },
    } as any);
    await publishingGenerator('dual', {
      mkdocs: { legacyCopyReadmeMdToIndexMd: true },
    }).run(options());
    const manifest = await fs.readJson(
      dir.resolve('output/_techdocs/source/manifest.json'),
    );
    expect(manifest.legacy).toBe(true);
    const home = manifest.pages.find((page: any) => page.route === '');
    const envelope = await fs.readJson(dir.resolve(`output/${home.file}`));
    expect(envelope.markdown).not.toContain('Legacy copied from README');
    expect(envelope.markdown).toContain('guide.mdx');
    expect(
      await fs.readFile(dir.resolve('output/index.html'), 'utf8'),
    ).toContain('Legacy copied from README');
    expect(
      await fs.readJson(dir.resolve('output/techdocs_metadata.json')),
    ).toMatchObject({ source: true, publishingMode: 'dual', etag: 'revision' });
    expect(
      await fs.pathExists(dir.resolve('output/search/search_index.json')),
    ).toBe(true);
    expect(
      await fs.pathExists(
        dir.resolve('output/_techdocs/source/search_index.json'),
      ),
    ).toBe(true);
  });

  it('rejects empty nav and empty discovered sites without replacing output', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Empty\nnav: []\n',
        docs: { 'index.md': '# Unlisted' },
      },
      output: { 'old.txt': 'keep' },
    } as any);
    await expect(generator().run(options())).rejects.toThrow(/no .*pages/i);
    await fs.writeFile(dir.resolve('input/mkdocs.yml'), 'site_name: Empty\n');
    await fs.remove(dir.resolve('input/docs/index.md'));
    await expect(generator().run(options())).rejects.toThrow(/no .*pages/i);
    expect(await fs.readFile(dir.resolve('output/old.txt'), 'utf8')).toBe(
      'keep',
    );
  });

  it('neutralizes unsafe markdown link schemes while preserving safe links', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Links\n',
        docs: {
          'index.mdx':
            '[script](javascript:alert%281%29)\n\n[upper](JaVaScRiPt:alert%281%29)\n\n[tab](jav&#x09;ascript:alert%281%29)\n\n[data](data:text/html,hello)\n\n![inline](data:image/png;base64,AAAA)\n\n[safe](https://example.org)\n\n[anchor](#heading)\n\n<a href="javascript:alert(1)">jsx-link</a>\n\n<a href="data:text/html,hello">jsx-data</a>\n\n<a href="javascript:alert(1)">multiple <strong>children</strong></a>\n\n<a href="https://example.org">jsx-safe</a>\n\n<script>sentinelScript()</script>\n\n<iframe src="https://example.org"></iframe>',
        },
      },
    } as any);
    await generator().run(options());
    const html = await fs.readFile(dir.resolve('output/index.html'), 'utf8');
    expect(html).toContain('href="#">script</a>');
    expect(html).toContain('href="#">upper</a>');
    expect(html).toContain('href="#">tab</a>');
    expect(html).toContain('href="#">data</a>');
    expect(html).toContain('src="data:image/png;base64,AAAA"');
    expect(html).toContain('href="https://example.org">safe</a>');
    expect(html).toContain('href="#heading">anchor</a>');
    expect(html).toContain('href="#">jsx-link</a>');
    expect(html).toContain('href="#">jsx-data</a>');
    expect(html).toContain('href="#">multiple <strong>children</strong></a>');
    expect(html).toContain('href="https://example.org">jsx-safe</a>');
    expect(html).not.toContain('sentinelScript');
    expect(html).toContain('<iframe src="https://example.org">');
    expect(html).toContain('src="mermaid.min.js"');
  });

  it('discovers md/mdx pages and supports legacy README fallback', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Discovery\n',
        'README.md': '# Intro',
        docs: { 'other.mdx': '# Other', nested: { 'index.md': '# Nested' } },
      },
    } as any);
    await generator({ mkdocs: { legacyCopyReadmeMdToIndexMd: true } }).run(
      options(),
    );
    expect(
      await fs.readFile(dir.resolve('output/index.html'), 'utf8'),
    ).toContain('Intro');
    expect(
      await fs.readFile(dir.resolve('output/other/index.html'), 'utf8'),
    ).toContain('Other');
    expect(
      await fs.readFile(dir.resolve('output/nested/index.html'), 'utf8'),
    ).toContain('Nested');
  });

  it('validates and sanitizes the manifest, including configured allowlists', async () => {
    const manifest =
      'site_name: Secure\nunsafe_key: value\nplugins:\n  - untrusted\n';
    dir.setContent({
      input: { 'mkdocs.yml': manifest, docs: { 'index.md': '# Hello' } },
    } as any);
    await generator().run(options());
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unsafe_key'),
    );
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('untrusted'),
    );
    expect(await fs.readFile(dir.resolve('input/mkdocs.yml'), 'utf8')).toBe(
      manifest,
    );
    jest.clearAllMocks();
    await generator({
      mkdocs: {
        dangerouslyAllowAdditionalKeys: ['unsafe_key'],
        dangerouslyAllowAdditionalPlugins: ['untrusted'],
      },
    }).run(options());
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'DANGEROUS: Allowing additional MkDocs configuration keys',
      ),
    );
    expect(logger.warn).not.toHaveBeenCalledWith(
      expect.stringContaining(
        'Removed the following unsupported configuration keys',
      ),
    );
    await fs.writeFile(
      dir.resolve('input/mkdocs.yml'),
      'site_name: Secure\ndocs_dir: ../outside\n',
    );
    await expect(generator().run(options())).rejects.toThrow(/docs_dir/);
  });

  it.each([
    ['text expression', '# Heading\n\n{process.exit()}'],
    ['flow expression', '{process.exit()}'],
    [
      'attribute expression',
      '<Admonition title={process.exit()}>text</Admonition>',
    ],
    ['attribute spread', '<Admonition {...process.env}>text</Admonition>'],
    ['import', "import X from './x.js'\n\n<X />"],
    ['export', 'export const secret = process.env\n\n# Test'],
  ])('rejects %s before executing repo code', async (_, source) => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Secure\n',
        docs: {
          [source.startsWith('# Heading') ? 'index.md' : 'index.mdx']: source,
        },
        'mdx.components.js': 'throw new Error("must not execute")',
      },
      output: { 'old.txt': 'keep' },
    } as any);
    const stream = new PassThrough();
    let log = '';
    stream.on('data', chunk => {
      log += chunk.toString();
    });
    await expect(
      generator().run({ ...options(), logStream: stream }),
    ).rejects.toThrow(
      /index.md[x]?.*techdocs.generator.mdx.allowRepoComponents/,
    );
    expect(log).toContain('index.md');
    expect(log).toContain('techdocs.generator.mdx.allowRepoComponents');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('allowRepoComponents'),
    );
    expect(await fs.readFile(dir.resolve('output/old.txt'), 'utf8')).toBe(
      'keep',
    );
  });

  it('permits opted-in imports, expressions and component mapping', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Trusted\n',
        'mdx.components.js':
          'module.exports = { Special: ({children}) => children };',
        docs: {
          'value.mjs': 'export const value = 42;',
          'index.mdx':
            "import { value } from './value.mjs'\n\n<Special>Value: {value}</Special>",
        },
      },
    } as any);
    await generator({ mdx: { allowRepoComponents: true } }).run(options());
    expect(
      await fs.readFile(dir.resolve('output/index.html'), 'utf8'),
    ).toContain('Value: 42');
  });

  it('reloads changed repo modules when rebuilding the same input directory', async () => {
    const copy = jest.spyOn(fs, 'copy');
    dir.setContent({
      node_modules: {
        'fixture-module': { 'index.js': "module.exports = 'Bare ';" },
      },
      input: {
        'mkdocs.yml': 'site_name: Trusted\n',
        'mdx.components.js':
          "module.exports = { Special: () => require('fixture-module') + require('./suffix.js') };",
        'suffix.js': "module.exports = 'First';",
        docs: {
          'value.mjs': 'export const value = 42;',
          'index.mdx':
            "import { value } from './value.mjs'\n\n<Special />\n\n{value}",
        },
      },
    } as any);
    const instance = generator({ mdx: { allowRepoComponents: true } });
    await instance.run(options());
    let html = await fs.readFile(dir.resolve('output/index.html'), 'utf8');
    expect(html).toContain('Bare First');
    expect(html).toContain('42');
    await fs.writeFile(
      dir.resolve('input/mdx.components.js'),
      "module.exports = { Special: () => require('fixture-module') + require('./suffix.js') + '!' };",
    );
    await fs.writeFile(
      dir.resolve('input/suffix.js'),
      "module.exports = 'Second';",
    );
    await fs.writeFile(
      dir.resolve('input/docs/value.mjs'),
      'export const value = 43;',
    );
    await instance.run(options());
    html = await fs.readFile(dir.resolve('output/index.html'), 'utf8');
    expect(html).toContain('Bare Second!');
    expect(html).toContain('43');
    expect(html).not.toContain('First');
    await fs.writeFile(dir.resolve('input/docs/index.mdx'), '<Special>');
    await expect(instance.run(options())).rejects.toThrow(/index.mdx/);
    const copies = copy.mock.calls
      .filter(([source]) => source === dir.resolve('input'))
      .map(([, destination]) => destination);
    expect(new Set(copies).size).toBe(3);
    for (const copiedPath of copies) {
      expect(copiedPath).toMatch(/\.techdocs-mdx-build-/);
      expect(await fs.pathExists(copiedPath)).toBe(false);
    }
  });

  it('falls back to the system temp directory when the sibling cannot be created', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Trusted\n',
        docs: { 'index.md': '# Hello' },
      },
    } as any);
    jest
      .spyOn(fs, 'mkdir')
      .mockImplementationOnce((() =>
        Promise.reject(
          new Error('read-only parent'),
        )) as unknown as typeof fs.mkdir);
    const makeTemp = jest.spyOn(fs, 'mkdtemp');
    await generator({ mdx: { allowRepoComponents: true } }).run(options());
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Bare module imports'),
    );
    const copiedPath = await (makeTemp.mock.results[0]
      .value as unknown as Promise<string>);
    expect(await fs.pathExists(copiedPath)).toBe(false);
    expect(
      await fs.readFile(dir.resolve('output/index.html'), 'utf8'),
    ).toContain('Hello');
  });

  it('fails on missing nav files and malformed MDX without replacing output', async () => {
    dir.setContent({
      input: {
        'mkdocs.yml': 'site_name: Test\nnav:\n - Missing: absent.md\n',
        docs: { 'index.md': '# Existing' },
      },
      output: { 'old.txt': 'keep' },
    } as any);
    await expect(generator().run(options())).rejects.toThrow(/absent.md/);
    await fs.writeFile(
      dir.resolve('input/mkdocs.yml'),
      'site_name: Test\nnav:\n - Escape: ../escape.md\n',
    );
    await expect(generator().run(options())).rejects.toThrow(
      'Invalid nav file: ../escape.md',
    );
    await fs.writeFile(
      dir.resolve('input/mkdocs.yml'),
      'site_name: Test\nnav:\n - Broken: index.md\n',
    );
    await fs.writeFile(dir.resolve('input/docs/index.md'), '<Admonition>');
    const stream = new PassThrough();
    let log = '';
    stream.on('data', chunk => {
      log += chunk.toString();
    });
    await expect(
      generator().run({ ...options(), logStream: stream }),
    ).rejects.toThrow(/index.md/);
    expect(log).toContain('index.md');
    expect(await fs.readFile(dir.resolve('output/old.txt'), 'utf8')).toBe(
      'keep',
    );
  });
});
