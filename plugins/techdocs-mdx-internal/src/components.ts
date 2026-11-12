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

import React from 'react';
import hljs from 'highlight.js';
import type GithubSlugger from 'github-slugger';

type Props = { children?: React.ReactNode; [key: string]: any };

export function components(
  slugger: GithubSlugger,
  link: (href: string) => string,
  asset: (src: string) => string,
) {
  const headings = Object.fromEntries(
    [1, 2, 3, 4, 5, 6].map(level => [
      `h${level}`,
      ({ children, ...props }: Props) => {
        const plainText = (node: React.ReactNode): string =>
          React.Children.toArray(node)
            .map(child => {
              if (React.isValidElement<Props>(child)) {
                return plainText(child.props.children);
              }
              if (typeof child === 'string' || typeof child === 'number') {
                return String(child);
              }
              return '';
            })
            .join('');
        const id = slugger.slug(plainText(children));
        return React.createElement(
          `h${level}`,
          { ...props, id },
          children,
          React.createElement(
            'a',
            {
              href: `#${id}`,
              className: 'headerlink',
              'aria-label': 'Link to this heading',
            },
            '¶',
          ),
        );
      },
    ]),
  );
  return {
    ...headings,
    a: ({ href = '', ...props }: Props) =>
      React.createElement('a', { ...props, href: link(href) }),
    img: ({ src = '', ...props }: Props) =>
      React.createElement('img', { ...props, src: asset(src) }),
    Admonition: ({ type = 'note', title, children }: Props) =>
      React.createElement(
        'aside',
        {
          className: `admonition ${
            ['note', 'info', 'tip', 'warning', 'danger'].includes(type)
              ? type
              : 'note'
          }`,
        },
        React.createElement('strong', null, title ?? type),
        children,
      ),
    Tabs: ({ children }: Props) => {
      const group = React.useId();
      return React.createElement(
        'div',
        { className: 'tabs' },
        React.Children.toArray(children).map((child, i) => {
          if (!React.isValidElement<Props>(child)) return child;
          const id = `${group}-${i}`;
          return React.createElement(
            'div',
            { className: 'tab', key: id },
            React.createElement('input', {
              type: 'radio',
              name: group,
              id,
              defaultChecked: i === 0,
            }),
            React.createElement('label', { htmlFor: id }, child.props.label),
            React.createElement(
              'div',
              { className: 'tab-content' },
              child.props.children,
            ),
          );
        }),
      );
    },
    TabItem: ({ children }: Props) =>
      React.createElement(React.Fragment, null, children),
    pre: ({ children, ...props }: Props) => {
      if (!React.isValidElement<Props>(children))
        return React.createElement('pre', props, children);
      const code = children.props;
      const language = /(?:^|\s)language-([^\s]+)/.exec(
        code.className ?? '',
      )?.[1];
      if (language === 'mermaid')
        return React.createElement(
          'pre',
          { className: 'mermaid' },
          code.children,
        );
      if (
        language &&
        hljs.getLanguage(language) &&
        typeof code.children === 'string'
      ) {
        return React.createElement(
          'pre',
          props,
          React.createElement('code', {
            className: `hljs language-${language}`,
            dangerouslySetInnerHTML: {
              __html: hljs.highlight(code.children, { language }).value,
            },
          }),
        );
      }
      return React.createElement('pre', props, children);
    },
  };
}
