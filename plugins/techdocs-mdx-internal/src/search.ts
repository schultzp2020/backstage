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

import { DomUtils, parseDocument } from 'htmlparser2';

type Node = ReturnType<typeof parseDocument>['children'][number];
type SearchEntry = { title: string; text: string; location: string };

/** Extracts the rendered document, excluding navigation and heading permalinks. */
export function searchEntries(
  html: string,
  title: string,
  location: string,
): SearchEntry[] {
  const all: string[] = [];
  const sections: { title: string; location: string; text: string[] }[] = [];
  let current: string[] | undefined;
  const textOf = (node: Node): string => {
    if (DomUtils.isText(node)) return node.data;
    if (DomUtils.isTag(node)) {
      if (node.attribs.class?.split(/\s+/).includes('headerlink')) return '';
      if (node.name === 'img') return node.attribs.alt ?? '';
    }
    return DomUtils.hasChildren(node)
      ? node.children.map(textOf).join(' ')
      : '';
  };
  const visit = (node: Node) => {
    if (node.type === 'script' || node.type === 'style') return;
    if (DomUtils.isTag(node)) {
      if (node.attribs.class?.split(/\s+/).includes('headerlink')) return;
      if (/^h[1-6]$/.test(node.name) && node.attribs.id) {
        const section = {
          title: textOf(node).replace(/\s+/g, ' ').trim(),
          location: `${location}#${node.attribs.id}`,
          text: [] as string[],
        };
        sections.push(section);
        current = section.text;
      }
      if (node.name === 'img') {
        if (node.attribs.alt) {
          all.push(node.attribs.alt);
          current?.push(node.attribs.alt);
        }
        return;
      }
    }
    if (DomUtils.isText(node)) {
      all.push(node.data);
      current?.push(node.data);
    }
    if (DomUtils.hasChildren(node)) node.children.forEach(visit);
  };
  parseDocument(html).children.forEach(visit);
  const clean = (parts: string[]) =>
    parts.join(' ').replace(/\s+/g, ' ').trim();
  return [
    { title, location, text: clean(all) },
    ...sections.map(section => ({ ...section, text: clean(section.text) })),
  ];
}
