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

import { Config } from '@backstage/config';
import { resolveSafeChildPath } from '@backstage/backend-plugin-api';
import { getMkdocsYml } from '@backstage/plugin-techdocs-node';
import type {
  GeneratorBase,
  GeneratorOptions,
  GeneratorRunOptions,
} from '@backstage/plugin-techdocs-node';
import {
  createOrUpdateMetadata,
  MKDOCS_SCHEMA,
  patchIndexPreBuild,
  runTechDocsMigration,
  sanitizeMkdocsYml,
  storeEtagMetadata,
  validateInputDirectory,
  validateMkdocsYaml,
} from '@backstage/plugin-techdocs-node/alpha';
import fs from 'fs-extra';
import yaml from 'js-yaml';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsxRuntime from 'react/jsx-runtime';
import { components } from './components';
import { searchEntries } from './search';

const style = `body{margin:0;font:16px/1.6 system-ui,sans-serif;color:#222} .layout{display:flex;max-width:80rem;margin:auto} nav{width:15rem;flex-shrink:0;padding:2rem} nav a{display:block;padding:.25rem} .nav-group{padding-left:1rem} main{max-width:48rem;padding:2rem;min-width:0} img{max-width:100%} pre{overflow:auto;background:#f5f5f5;padding:1rem} .headerlink{margin-left:.4em;opacity:.4} .admonition{border-left:4px solid #448aff;background:#f3f7ff;padding:.5rem 1rem;margin:1rem 0}.admonition.tip{border-color:#00bfa5}.admonition.warning{border-color:#ff9100}.admonition.danger{border-color:#ff1744}.tabs{display:flex;flex-wrap:wrap}.tab{display:contents}.tab input{position:absolute;opacity:0}.tab label{padding:.5rem 1rem;cursor:pointer;border-bottom:2px solid #ddd}.tab input:focus-visible+label{outline:2px solid}.tab input:checked+label{border-color:#4051b5}.tab-content{display:none;order:1;width:100%}.tab input:checked+label+.tab-content{display:block}.hljs-keyword,.hljs-selector-tag{color:#a626a4}.hljs-string,.hljs-attr{color:#50a14f}.hljs-number,.hljs-literal{color:#986801}.hljs-comment{color:#777} footer{display:flex;justify-content:space-between;margin-top:3rem}@media(max-width:700px){.layout{display:block}nav{width:auto;padding:1rem}main{padding:1rem}}`;

type Page = { title: string; source: string; output: string };
type NavItem = {
  title: string;
  page?: Page;
  href?: string;
  children?: NavItem[];
};
type Manifest = { site_name?: string; nav?: unknown };

function outputPath(source: string) {
  const withoutExtension = source.replace(/\.mdx?$/i, '');
  return path.posix.join(
    path.posix.basename(withoutExtension).toLowerCase() === 'index'
      ? path.posix.dirname(withoutExtension)
      : withoutExtension,
    'index.html',
  );
}

function relativeUrl(from: string, to: string) {
  const relative = path.posix.relative(path.posix.dirname(from), to);
  return relative || './';
}

// TechDocs routes represent page directories; the reader appends index.html.
function relativePageUrl(from: string, to: string) {
  const relative = path.posix.relative(
    path.posix.dirname(from),
    path.posix.dirname(to),
  );
  return relative ? `${relative}/` : './';
}

function readNav(nav: unknown): NavItem[] {
  if (!Array.isArray(nav)) throw new Error('mkdocs.yml nav must be a list');
  const item = (title: string, target: unknown): NavItem => {
    if (Array.isArray(target)) return { title, children: readNav(target) };
    if (typeof target !== 'string')
      throw new Error(`Invalid nav entry: ${title}`);
    if (/^(?:https?:|mailto:|#)/i.test(target)) return { title, href: target };
    return {
      title,
      page: { title, source: target, output: outputPath(target) },
    };
  };
  return nav.flatMap(entry => {
    if (typeof entry === 'string') return [item(entry, entry)];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error('Invalid mkdocs.yml nav entry');
    return Object.entries(entry).map(([title, target]) => item(title, target));
  });
}

function flattenNav(items: NavItem[]): Page[] {
  return items.flatMap(item =>
    item.page ? [item.page] : flattenNav(item.children ?? []),
  );
}

// MDX expressions and ESM execute on the build host, just like repo components.
function rejectRepoCode() {
  return (tree: any) => {
    const visit = (node: any) => {
      if (
        [
          'mdxjsEsm',
          'mdxFlowExpression',
          'mdxTextExpression',
          'mdxJsxAttributeValueExpression',
          'mdxJsxExpressionAttribute',
        ].includes(node.type)
      ) {
        throw new Error(
          'MDX expressions and imports require techdocs.generator.mdx.allowRepoComponents',
        );
      }
      for (const attribute of node.attributes ?? []) visit(attribute);
      if (node.value && typeof node.value === 'object') visit(node.value);
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}

/** Generates static TechDocs pages from MDX. @public */
export class TechdocsMdxGenerator implements GeneratorBase {
  private readonly config: Config;
  private readonly runIn: string;
  private readonly allowRepoComponents: boolean;
  private readonly additionalKeys?: string[];
  private readonly additionalPlugins?: string[];
  private readonly legacyCopy: boolean;

  static fromConfig(config: Config, options: GeneratorOptions) {
    const generator = new TechdocsMdxGenerator(config);
    if (
      generator.runIn !== 'local' &&
      config.getOptionalString('techdocs.migration.publishing') !== 'source'
    ) {
      options.logger.warn(
        `techdocs.generator.runIn is '${generator.runIn}'; the MDX engine only supports 'local' for static output, so MDX builds will fail.`,
      );
    }
    return generator;
  }

  constructor(config: Config) {
    this.config = config;
    this.runIn =
      config.getOptionalString('techdocs.generator.runIn') ?? 'local';
    this.allowRepoComponents =
      config.getOptionalBoolean('techdocs.generator.mdx.allowRepoComponents') ??
      false;
    this.additionalKeys = config.getOptionalStringArray(
      'techdocs.generator.mkdocs.dangerouslyAllowAdditionalKeys',
    );
    this.additionalPlugins = config.getOptionalStringArray(
      'techdocs.generator.mkdocs.dangerouslyAllowAdditionalPlugins',
    );
    this.legacyCopy =
      config.getOptionalBoolean(
        'techdocs.generator.mkdocs.legacyCopyReadmeMdToIndexMd',
      ) ?? false;
  }

  async run(options: GeneratorRunOptions): Promise<void> {
    if (
      this.allowRepoComponents &&
      this.config.getOptionalString('techdocs.migration.publishing') ===
        'source'
    ) {
      options.logger.warn(
        'techdocs.generator.mdx.allowRepoComponents has no effect in source publishing mode; repository code is not executed.',
      );
    }
    await runTechDocsMigration(this.config, options, () =>
      this.runLegacy(options),
    );
  }

  private async runLegacy(options: GeneratorRunOptions): Promise<void> {
    if (this.runIn !== 'local') {
      throw new Error(
        `Invalid techdocs.generator.runIn value '${this.runIn}': the MDX engine only supports 'local'.`,
      );
    }
    await validateInputDirectory(options.inputDir);
    if (!this.allowRepoComponents) {
      await this.runBuild(options);
      return;
    }

    // Each trusted build needs fresh module URLs: Node caches ESM and CJS imports.
    let copyDir = path.join(
      path.dirname(path.resolve(options.inputDir)),
      `.techdocs-mdx-build-${randomUUID()}`,
    );
    try {
      await fs.mkdir(copyDir);
    } catch (error) {
      options.logger.warn(
        `Could not create a sibling input copy (${error}); falling back to the system temporary directory. Bare module imports from repository components may not resolve.`,
      );
      copyDir = await fs.mkdtemp(path.join(os.tmpdir(), 'techdocs-mdx-input-'));
    }
    try {
      await fs.copy(options.inputDir, copyDir, { dereference: true });
      await this.runBuild({ ...options, inputDir: copyDir });
    } finally {
      await fs.remove(copyDir);
    }
  }

  private async runBuild(options: GeneratorRunOptions): Promise<void> {
    const { inputDir, outputDir, logger, logStream, etag, siteOptions } =
      options;
    const manifest = await getMkdocsYml(inputDir, siteOptions);
    const configDir = path.dirname(manifest.path);
    const docsDir = await validateMkdocsYaml(configDir, manifest.content);
    if (this.legacyCopy)
      await patchIndexPreBuild({ inputDir: configDir, logger, docsDir });
    const docsPath = resolveSafeChildPath(configDir, docsDir ?? 'docs');
    // Sanitize a temporary copy, never the source manifest.
    const sanitized = path.join(configDir, `.mkdocs-mdx-${randomUUID()}.yml`);
    let config: Manifest;
    try {
      await fs.writeFile(sanitized, manifest.content);
      await sanitizeMkdocsYml(
        sanitized,
        logger,
        this.additionalKeys,
        this.additionalPlugins,
      );
      config = yaml.load(await fs.readFile(sanitized, 'utf8'), {
        schema: MKDOCS_SCHEMA,
      }) as Manifest;
    } finally {
      await fs.remove(sanitized);
    }
    const mappingPath = path.join(inputDir, 'mdx.components.js');
    let repoComponents = {};
    if (await fs.pathExists(mappingPath)) {
      if (this.allowRepoComponents) {
        // Opting in executes arbitrary repository JavaScript on the build host.
        const mapping = await import(pathToFileURL(mappingPath).href);
        repoComponents = mapping.default ?? mapping;
      } else {
        logger.warn(
          'Ignoring mdx.components.js; set techdocs.generator.mdx.allowRepoComponents to execute repository code',
        );
      }
    }
    const files = await fs.readdir(docsPath, {
      recursive: true,
      withFileTypes: true,
    });
    const discovered = files
      .filter(entry => entry.isFile() && /\.mdx?$/i.test(entry.name))
      .map(entry =>
        path
          .relative(docsPath, path.join(entry.parentPath, entry.name))
          .split(path.sep)
          .join('/'),
      )
      .sort();
    const navItems =
      config.nav === undefined
        ? discovered.map(source => ({
            title: source.replace(/\.mdx?$/i, ''),
            page: {
              title: source.replace(/\.mdx?$/i, ''),
              source,
              output: outputPath(source),
            },
          }))
        : readNav(config.nav);
    const pages = flattenNav(navItems);
    if (pages.length === 0)
      throw new Error('No documentation pages found for the MDX engine');
    const seen = new Set<string>();
    for (const page of pages) {
      if (!/\.mdx?$/i.test(page.source))
        throw new Error(`Invalid nav file: ${page.source}`);
      try {
        resolveSafeChildPath(docsPath, page.source);
      } catch (error) {
        throw new Error(`Invalid nav file: ${page.source}`, { cause: error });
      }
      if (seen.has(page.output.toLowerCase()))
        throw new Error(`Duplicate output path: ${page.source}`);
      seen.add(page.output.toLowerCase());
    }
    const stage = `${outputDir}.mdx-${randomUUID()}`;
    try {
      await fs.ensureDir(stage);
      await fs.copy(docsPath, stage, {
        dereference: true,
        filter: src => !/\.mdx?$/i.test(src),
      });
      const [{ evaluate }, { default: GithubSlugger }] = await Promise.all([
        import('@mdx-js/mdx'),
        import('github-slugger'),
      ]);
      const searchDocs: ReturnType<typeof searchEntries> = [];
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const sourcePath = resolveSafeChildPath(docsPath, page.source);
        try {
          const source = await fs.readFile(sourcePath, 'utf8');
          const rewrite = (url: string, isAsset: boolean) => {
            let decodedUrl = url;
            try {
              decodedUrl = decodeURI(url);
            } catch {
              // Preserve the existing handling of malformed URLs below.
            }
            if (
              !isAsset &&
              /^(?:javascript|data):/i.test(
                [...decodedUrl]
                  .filter(char => char.charCodeAt(0) > 32)
                  .join(''),
              )
            )
              return '#';
            if (!url || /^(?:[a-z][a-z\d+.-]*:|\/|#|\?)/i.test(url)) return url;
            const match = /^([^?#]*)(.*)$/.exec(url)!;
            const target = path.posix.normalize(
              path.posix.join(
                path.posix.dirname(page.source),
                decodeURI(match[1]),
              ),
            );
            if (target === '..' || target.startsWith('../')) return url;
            if (!isAsset && /\.mdx?$/i.test(target)) {
              return (
                relativePageUrl(page.output, outputPath(target)) + match[2]
              );
            }
            return relativeUrl(page.output, target) + match[2];
          };
          const pageComponents = components(
            new GithubSlugger(),
            href => rewrite(href, false),
            src => rewrite(src, true),
          );
          // MDX compiles literal JSX intrinsics directly, bypassing components.a.
          const wrapJsx =
            (create: typeof jsxRuntime.jsx): typeof jsxRuntime.jsx =>
            (type, props, key) => {
              if (type === 'script') return create(React.Fragment, {}, key);
              return create(type === 'a' ? pageComponents.a : type, props, key);
            };
          const compiled = await evaluate(source, {
            ...jsxRuntime,
            jsx: wrapJsx(jsxRuntime.jsx),
            jsxs: wrapJsx(jsxRuntime.jsxs),
            baseUrl: pathToFileURL(sourcePath),
            remarkPlugins: this.allowRepoComponents ? [] : [rejectRepoCode],
          });
          const content = React.createElement(compiled.default, {
            components: { ...pageComponents, ...repoComponents },
          });
          const contentHtml = renderToStaticMarkup(content);
          const location = page.output.replace(/index\.html$/, '');
          searchDocs.push(...searchEntries(contentHtml, page.title, location));
          const nav = React.createElement(
            'nav',
            { 'aria-label': 'Documentation' },
            React.createElement(
              'strong',
              null,
              config.site_name ?? 'Documentation',
            ),
            (function renderItems(items: NavItem[]): React.ReactNode {
              return items.map((item, index) =>
                item.children
                  ? React.createElement(
                      'section',
                      { key: index },
                      React.createElement('span', null, item.title),
                      React.createElement(
                        'div',
                        { className: 'nav-group' },
                        renderItems(item.children),
                      ),
                    )
                  : React.createElement(
                      'a',
                      {
                        key: index,
                        href: item.page
                          ? relativePageUrl(page.output, item.page.output)
                          : item.href,
                        'aria-current': item.page === page ? 'page' : undefined,
                      },
                      item.title,
                    ),
              );
            })(navItems),
          );
          const adjacent = (item: Page | undefined, label: string) =>
            item
              ? React.createElement(
                  'a',
                  { href: relativePageUrl(page.output, item.output) },
                  `${label}: ${item.title}`,
                )
              : React.createElement('span');
          const shell = React.createElement(
            'html',
            { lang: 'en' },
            React.createElement(
              'head',
              null,
              React.createElement('meta', { charSet: 'utf-8' }),
              React.createElement('meta', {
                name: 'viewport',
                content: 'width=device-width, initial-scale=1',
              }),
              React.createElement(
                'title',
                null,
                `${page.title} - ${config.site_name ?? 'Documentation'}`,
              ),
              React.createElement('link', {
                rel: 'stylesheet',
                href: relativeUrl(page.output, 'techdocs-mdx.css'),
              }),
              React.createElement('script', {
                src: relativeUrl(page.output, 'mermaid.min.js'),
                defer: true,
              }),
              React.createElement('script', {
                src: relativeUrl(page.output, 'techdocs-mdx.js'),
                defer: true,
              }),
            ),
            React.createElement(
              'body',
              null,
              React.createElement(
                'div',
                { className: 'layout' },
                nav,
                React.createElement(
                  'main',
                  null,
                  React.createElement('div', {
                    dangerouslySetInnerHTML: { __html: contentHtml },
                  }),
                  React.createElement(
                    'footer',
                    null,
                    adjacent(pages[i - 1], 'Previous'),
                    adjacent(pages[i + 1], 'Next'),
                  ),
                ),
              ),
            ),
          );
          await fs.outputFile(
            path.join(stage, page.output),
            `<!doctype html>${renderToStaticMarkup(shell)}`,
          );
        } catch (error) {
          const message = `Failed to compile ${page.source}: ${
            error instanceof Error ? error.message : String(error)
          }`;
          logger.error(message);
          logStream?.write(`${message}\n`);
          throw new Error(message, { cause: error });
        }
      }
      await fs.outputJson(path.join(stage, 'search/search_index.json'), {
        docs: searchDocs,
      });
      await fs.writeFile(path.join(stage, 'techdocs-mdx.css'), style);
      await fs.writeFile(
        path.join(stage, 'techdocs-mdx.js'),
        'mermaid.initialize({startOnLoad:true,securityLevel:"strict"});\n',
      );
      await fs.copyFile(
        path.join(
          path.dirname(require.resolve('mermaid/package.json')),
          'dist/mermaid.min.js',
        ),
        path.join(stage, 'mermaid.min.js'),
      );
      const metadata = path.join(stage, 'techdocs_metadata.json');
      await createOrUpdateMetadata(metadata, logger, 'mdx');
      if (etag) await storeEtagMetadata(metadata, etag);
      // Keep the previous site if installing the completed build fails.
      const backup = `${outputDir}.mdx-backup-${randomUUID()}`;
      const hadOutput = await fs.pathExists(outputDir);
      if (hadOutput) await fs.move(outputDir, backup);
      try {
        await fs.move(stage, outputDir);
      } catch (error) {
        if (hadOutput) await fs.move(backup, outputDir);
        throw error;
      }
      if (hadOutput) await fs.remove(backup);
    } finally {
      await fs.remove(stage);
    }
  }
}
