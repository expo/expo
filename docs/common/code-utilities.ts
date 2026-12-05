import { Prism } from 'prism-react-renderer';
import { Children, ReactElement, ReactNode, PropsWithChildren, isValidElement } from 'react';

import { sdkVersionValues } from '~/ui/components/SDKTables/utils';

import { toString } from './utilities';

/**
 * Build the code block variables map for a given SDK version entry.
 * Variables can be used in fenced code blocks with the `{{variableName}}` syntax.
 */
function buildVariablesForSdk(sdk: (typeof sdkVersionValues)[0]): Record<string, string> {
  return {
    '{{iosDeploymentTarget}}': sdk.ios.replace('+', ''),
    '{{androidVersion}}': sdk.android.replace('+', ''),
    '{{compileSdkVersion}}': sdk.compileSdkVersion,
    '{{targetSdkVersion}}': sdk.targetSdkVersion,
    '{{buildToolsVersion}}': sdk.buildToolsVersion,
    '{{reactNativeVersion}}': sdk['react-native'],
    '{{xcodeVersion}}': sdk.xcode.replace('+', ''),
    '{{nodeVersion}}': sdk.node,
    '{{reactVersion}}': sdk.react,
    '{{expoSdkVersion}}': sdk.sdk,
    '{{expoSdkMajorVersion}}': sdk.sdk.split('.')[0],
  };
}

const variablesCache = new Map<string, Record<string, string>>();

function getVariablesForVersion(version?: string): Record<string, string> {
  const cacheKey = version ?? 'latest';
  const cached = variablesCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  let sdk = sdkVersionValues[0];
  if (version && version !== 'latest' && version !== 'unversioned') {
    const normalized = version.replace(/^v/, '');
    const match = sdkVersionValues.find(s => s.sdk === normalized);
    if (match) {
      sdk = match;
    }
  }

  const variables = buildVariablesForSdk(sdk);
  variablesCache.set(cacheKey, variables);
  return variables;
}

function replaceCodeBlockVariables(value: string, version?: string): string {
  const variables = getVariablesForVersion(version);
  let result = value;
  for (const [key, val] of Object.entries(variables)) {
    result = result.replaceAll(key, val);
  }
  const unreplaced = result.match(/{{[A-Za-z]+}}/g);
  if (unreplaced) {
    throw new Error(
      `Unknown code block variable(s): ${[...new Set(unreplaced)].join(', ')}. ` +
        `Available: ${Object.keys(variables).join(', ')}`
    );
  }
  return result;
}

// Read more: https://github.com/FormidableLabs/prism-react-renderer#custom-language-support
async function initPrismAsync() {
  (typeof global !== 'undefined' ? global : window).Prism = Prism;
  await import('~/ui/components/Snippet/prism-bash');
  await import('prismjs/components/prism-diff');
  await import('prismjs/components/prism-groovy');
  await import('prismjs/components/prism-ini');
  await import('prismjs/components/prism-java');
  await import('prismjs/components/prism-json');
  await import('prismjs/components/prism-objectivec');
  await import('prismjs/components/prism-properties');
  await import('prismjs/components/prism-ruby');
  await import('prismjs/components/prism-ignore');
}

await initPrismAsync();

export const EXPAND_SNIPPET_BOUND = 408;
export const LANGUAGES_REMAP: Record<string, string> = {
  'objective-c': 'objc',
  sh: 'bash',
  rb: 'ruby',
};

export function cleanCopyValue(value: string, version?: string) {
  return replaceCodeBlockVariables(value, version)
    .replace(/\/\*\s?@(info[^*]+|end|hide[^*]+).?\*\//g, '')
    .replace(/#\s?@(info[^#]+|end|hide[^#]+).?#/g, '')
    .replace(/<!--\s?@(info[^<>]+|end|hide[^<>]+).?-->/g, '')
    .replace(/\/\*\s?@(tutinfo[^*]+|end|hide[^*]+).?\*\//g, '')
    .replace(/#\s?@(tutinfo[^#]+|end|hide[^#]+).?#/g, '')
    .replace(/<!--\s?@(tutinfo[^<>]+|end|hide[^<>]+).?-->/g, '')
    .replace(/%%placeholder-start%%.*%%placeholder-end%%/g, '')
    .replace(/^ +\r?\n|\n +\r?$/gm, '');
}

export function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function replaceXmlCommentsWithAnnotations(value: string) {
  return value
    .replace(
      /<span class="token (comment|plain-text)">&lt;!-- @info (.*?)--><\/span>\s*/g,
      (match, type, content) => {
        return content
          ? `<span class="code-annotation with-tooltip" tabindex="0" data-tooltip="${escapeHtml(
              content
            )}">`
          : '<span class="code-annotation">';
      }
    )
    .replace(
      /<span class="token (comment|plain-text)">&lt;!-- @hide (.*?)--><\/span>\s*/g,
      (match, type, content) => {
        return `<span><span class="code-hidden">%%placeholder-start%%</span><span class="code-placeholder">${escapeHtml(
          content
        )}</span><span class="code-hidden">%%placeholder-end%%</span><span class="code-hidden">`;
      }
    )
    .replace(/\s*<span class="token (comment|plain-text)">&lt;!-- @end --><\/span>/g, '</span>');
}

export function replaceHashCommentsWithAnnotations(value: string) {
  return value
    .replace(
      /<span class="token (comment|plain-text)"># @info (.*?)#<\/span>\s*/g,
      (match, type, content) => {
        return content
          ? `<span class="code-annotation with-tooltip" tabindex="0" data-tooltip="${escapeHtml(
              content
            )}">`
          : '<span class="code-annotation">';
      }
    )
    .replace(
      /<span class="token (comment|plain-text)"># @hide (.*?)#<\/span>\s*/g,
      (match, type, content) => {
        return `<span><span class="code-hidden">%%placeholder-start%%</span><span class="code-placeholder">${escapeHtml(
          content
        )}</span><span class="code-hidden">%%placeholder-end%%</span><span class="code-hidden">`;
      }
    )
    .replace(/\s*<span class="token (comment|plain-text)"># @end #<\/span>/g, '</span>');
}

export function replaceSlashCommentsWithAnnotations(value: string) {
  return value
    .replace(
      /<span clas{2}="token (com{2}ent|plain-text)">(\s*)\/\* @info (.*?)\*\/\s*<\/span>\s*/g,
      (match, type, beforeWhitespace, content) => {
        return content
          ? `${beforeWhitespace}<span class="code-annotation with-tooltip" tabindex="0" data-tooltip="${escapeHtml(
              content
            )}">`
          : `${beforeWhitespace}<span class="code-annotation">`;
      }
    )
    .replace(
      /<span clas{2}="token (com{2}ent|plain-text)">(\s*)\/\* @hide (.*?)\*\/(\s*)<\/span>\s*/g,
      (match, type, beforeWhitespace, content, afterWhitespace) => {
        return `<span><span class="code-hidden">%%placeholder-start%%</span><span class="code-placeholder">${beforeWhitespace}${escapeHtml(
          content
        )}${afterWhitespace}</span><span class="code-hidden">%%placeholder-end%%</span><span class="code-hidden">`;
      }
    )
    .replace(
      /\s*<span clas{2}="token (com{2}ent|plain-text)">\s*\/\* @end \*\/(\s*)<\/span>/g,
      (match, type, afterWhitespace) => `</span>${afterWhitespace}`
    );
}

export function replaceSlashCommentsWithAnnotationsForTutorial(value: string) {
  return value
    .replace(
      /<span clas{2}="token (com{2}ent|plain-text)">(\s*)\/\* @tutinfo (.*?)\*\/\s*<\/span>\s*/g,
      (match, type, beforeWhitespace, content) => {
        return content
          ? `${beforeWhitespace}<span class="tutorial-code-annotation with-tooltip" tabindex="0" data-tooltip="${escapeHtml(
              content
            )}">`
          : `${beforeWhitespace}<span class="tutorial-code-annotation">`;
      }
    )
    .replace(
      /<span clas{2}="token (com{2}ent|plain-text)">(\s*)\/\* @hide (.*?)\*\/(\s*)<\/span>\s*/g,
      (match, type, beforeWhitespace, content, afterWhitespace) => {
        return `<span><span class="code-hidden">%%placeholder-start%%</span><span class="code-placeholder">${beforeWhitespace}${escapeHtml(
          content
        )}${afterWhitespace}</span><span class="code-hidden">%%placeholder-end%%</span><span class="code-hidden">`;
      }
    )
    .replace(
      /\s*<span clas{2}="token (com{2}ent|plain-text)">\s*\/\* @end \*\/(\s*)<\/span>/g,
      (match, type, afterWhitespace) => `</span>${afterWhitespace}`
    );
}

function partition<T>(items: T[], predicate: (item: T) => boolean): [T[], T[]] {
  const matched: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    (predicate(item) ? matched : rest).push(item);
  }
  return [matched, rest];
}

export function parseValue(value: string) {
  if (value.startsWith('@@@')) {
    const valueChunks = value.split('@@@');
    const titleChunks = valueChunks[1].split('|');
    // Boolean params are bare flags (no `=`) because an `=` in the code fence meta
    // breaks Vale's code block detection via the TokenIgnores patterns in .vale.ini.
    const BOOLEAN_PARAMS = ['wrap'];
    const [params, title] = partition(
      titleChunks,
      chunk => (chunk.includes('=') && !chunk.includes(' ')) || BOOLEAN_PARAMS.includes(chunk)
    );
    return {
      title: title[0],
      params: Object.assign(
        {},
        ...params.map(param => {
          const [key, value = 'true'] = param.split('=');
          return { [key]: value };
        })
      ) as Record<string, string>,
      value: valueChunks[2],
    };
  }
  return {
    value,
  };
}

export function findNodeByPropInChildren<T>(
  element: ReactElement,
  propToFind: string
): PropsWithChildren<{ [propToFind]: T }> | T | null {
  if (!isValidElement<PropsWithChildren>(element)) {
    return null;
  }

  const props = element.props as PropsWithChildren<{ [propToFind]: T }>;
  if (props && Object.prototype.hasOwnProperty.call(props, propToFind)) {
    return props;
  }

  const { children } = props;
  if (!children) {
    return null;
  }

  if (Array.isArray(children)) {
    for (const child of Children.toArray(children)) {
      const found = findNodeByPropInChildren<T>(child as ReactElement, propToFind);
      if (found) {
        return found;
      }
    }
    return null;
  }

  return findNodeByPropInChildren<T>(children as ReactElement, propToFind);
}

export function getCodeBlockDataFromChildren(children?: ReactNode, className?: string) {
  if (typeof children === 'string') {
    return {
      ...parseValue(children),
      language: className ? className.split('-')[1] : 'jsx',
    };
  }
  const codeNode = findNodeByPropInChildren<PropsWithChildren<{ className: string }>>(
    children as ReactElement,
    'className'
  );
  const code = parseValue(toString(codeNode?.children));
  const codeLanguage =
    typeof codeNode?.className === 'string' ? codeNode.className.split('-')[1] : 'jsx';

  return { ...code, language: codeLanguage };
}

export function getCollapseHeight(params?: Record<string, string>) {
  const customCollapseHeight = params?.collapseHeight;
  return customCollapseHeight ? Number(customCollapseHeight) : EXPAND_SNIPPET_BOUND;
}

function getPrismLanguageName(className?: string) {
  const lang = className?.split('-').at(-1)?.toLowerCase();
  if (!lang) {
    return undefined;
  }
  return lang in LANGUAGES_REMAP ? LANGUAGES_REMAP[lang] : lang;
}

export function isPrismLanguageSupported(className?: string) {
  const lang = getPrismLanguageName(className);
  return !lang || lang in Prism.languages;
}

export function getCodeData(value: string, className?: string, version?: string) {
  // mdx will add the class `language-foo` to codeblocks with the tag `foo`
  // if this class is present, we want to slice out `language-`
  const lang = getPrismLanguageName(className);
  if (!lang) {
    return value;
  }

  const grammar = Prism.languages[lang as keyof typeof Prism.languages];
  if (!grammar) {
    throw new Error(`docs currently do not support language: ${lang}`);
  }

  const processedValue = replaceCodeBlockVariables(value, version);
  const rawHtml = Prism.highlight(processedValue, grammar, lang);
  if (['properties', 'ruby', 'bash', 'yaml', 'yml'].includes(lang)) {
    return replaceHashCommentsWithAnnotations(rawHtml);
  } else if (['xml', 'html'].includes(lang)) {
    return replaceXmlCommentsWithAnnotations(rawHtml);
  } else if (value.includes('tut')) {
    return replaceSlashCommentsWithAnnotationsForTutorial(rawHtml);
  } else {
    return replaceSlashCommentsWithAnnotations(rawHtml);
  }
}
