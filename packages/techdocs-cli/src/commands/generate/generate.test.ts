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

import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import generate from './generate';

describe('generate', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'techdocs-generate-'));
  });

  afterEach(async () => {
    await fs.remove(root);
  });

  it('publishes .mdx pages as declarative source in source mode', async () => {
    await fs.outputFile(
      path.join(root, 'docs/index.md'),
      '# Home\n\nPlain page.\n',
    );
    await fs.outputFile(
      path.join(root, 'docs/guide.mdx'),
      '# Guide\n\n<Admonition type="note" title="Note">Literal JSX.</Admonition>\n',
    );
    const outputDir = path.join(root, 'site');

    await generate({
      sourceDir: root,
      outputDir,
      publishing: 'source',
    });

    const manifest = await fs.readJson(
      path.join(outputDir, '_techdocs/source/manifest.json'),
    );
    expect(manifest.pages).toHaveLength(2);
    const mdxPage = manifest.pages.find(
      (page: { path: string }) => page.path === 'guide.mdx',
    );
    expect(mdxPage.format).toBe('mdx');
    expect(mdxPage.route).toBe('guide/');
    const metadata = await fs.readJson(
      path.join(outputDir, 'techdocs_metadata.json'),
    );
    expect(metadata.source).toBe(true);
    expect(metadata.publishingMode).toBe('source');
  });

  it('selects the MDX engine for source generation', async () => {
    await fs.outputFile(
      path.join(root, 'docs/index.mdx'),
      '# Home\n\n<Admonition type="tip">Literal JSX.</Admonition>\n',
    );
    const outputDir = path.join(root, 'site');

    await generate({
      sourceDir: root,
      outputDir,
      publishing: 'source',
      engine: 'mdx',
    });

    const manifest = await fs.readJson(
      path.join(outputDir, '_techdocs/source/manifest.json'),
    );
    expect(manifest.pages).toHaveLength(1);
    expect(manifest.pages[0]).toMatchObject({
      path: 'index.mdx',
      route: '',
      format: 'mdx',
    });
  });
});
