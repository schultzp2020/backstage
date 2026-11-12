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

import http from 'node:http';
import { TechdocsMdxGenerator } from '@internal/techdocs-mdx';
import { EngineConfig } from './types';

// The MDX engine has no binary or dev server: it renders inside the CLI's
// Node process, exactly like in the backend. Only `generate` reaches this
// config's generator; the HTML preview paths throw with guidance below.
export const mdxConfig: EngineConfig = {
  binary: 'in-process',
  defaultImage: '',
  serveCommand: 'serve',
  startupLogPattern: /TechDocs MDX/,
  buildArgs(): string[] {
    return [];
  },
  serveArgs(): string[] {
    throw new Error(
      "The MDX engine has no dev server; pass '--publishing source' or '--publishing dual' to preview MDX pages in the source reader.",
    );
  },
  createGenerator(config, options) {
    return TechdocsMdxGenerator.fromConfig(config, options);
  },
  transformHtml(html: string): string {
    return html;
  },
  handleReloadRequest(
    _req: http.IncomingMessage,
    res: http.ServerResponse,
  ): void {
    res.statusCode = 501;
    res.end();
  },
};
