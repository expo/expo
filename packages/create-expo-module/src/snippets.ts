import ejs from 'ejs';
import fs from 'node:fs';
import path from 'node:path';

import type { ModulesApi } from './modulesApi';
import type { Feature, TemplateProjectData } from './types';
import { writeFileAsync, type WriteFile } from './utils/files';

export type FileSnippetData = { project: TemplateProjectData };

const MODULE_LEVEL_FEATURES: Feature[] = [
  'Event',
  'Constant',
  'Function',
  'AsyncFunction',
  'View',
  'SharedObject',
  'SwiftUIView',
  'SwiftUIModifier',
  'ComposeView',
  'ComposeModifier',
];

const VIEW_LEVEL_FEATURES: Feature[] = ['ViewEvent'];
const WEB_MODULE_FEATURES: Feature[] = ['Constant', 'Function', 'AsyncFunction'];
const APP_SNIPPET_FEATURES: Feature[] = [
  'Constant',
  'Function',
  'AsyncFunction',
  'Event',
  'View',
  'SharedObject',
  'SwiftUIView',
  'SwiftUIModifier',
  'ComposeView',
  'ComposeModifier',
];

async function readSnippet(
  snippetsDir: string,
  feature: string,
  filename: string
): Promise<string | null> {
  const snippetPath = path.join(snippetsDir, feature, filename);
  try {
    return await fs.promises.readFile(snippetPath, 'utf8');
  } catch (err: any) {
    if (err?.code !== 'ENOENT') throw err;
    return null;
  }
}

async function renderSnippet(
  snippetsDir: string,
  feature: string,
  filename: string,
  data: object
): Promise<string> {
  const template = await readSnippet(snippetsDir, feature, filename);
  if (!template) return '';
  return ejs.render(template, data);
}

/**
 * Builds the content for the moduleSnippetsSwift / moduleSnippetsKt slots.
 */
export async function buildModuleSnippets(
  snippetsDir: string,
  features: string[],
  data: object,
  ext: 'swift' | 'kt',
  viewSnippets = '',
  modulesApi: ModulesApi = 'v1'
): Promise<string> {
  const dataWithView = { ...data, viewSnippets };
  // Features without a `module.v2.<ext>.ejs` snippet, like `View`, add nothing to the class body.
  const filename = modulesApi === 'v2' ? `module.v2.${ext}.ejs` : `module.${ext}.ejs`;
  const selected = MODULE_LEVEL_FEATURES.filter((f) => features.includes(f));
  const parts = await Promise.all(
    selected.map((feature) => renderSnippet(snippetsDir, feature, filename, dataWithView))
  );
  return parts
    .filter(Boolean)
    .map((p) => p.trimEnd())
    .join('\n\n');
}

/**
 * Builds the content for the viewSnippetsSwift / viewSnippetsKt slots.
 */
export async function buildViewSnippets(
  snippetsDir: string,
  features: string[],
  data: object,
  ext: 'swift' | 'kt'
): Promise<string> {
  const selected = VIEW_LEVEL_FEATURES.filter((f) => features.includes(f));
  const parts = await Promise.all(
    selected.map((feature) => renderSnippet(snippetsDir, feature, `view-block.${ext}.ejs`, data))
  );
  return parts.filter(Boolean).join('\n');
}

/**
 * Builds the class body content for the web module implementation slot.
 */
export async function buildWebModuleSnippets(
  snippetsDir: string,
  features: string[],
  data: object
): Promise<string> {
  const selected = WEB_MODULE_FEATURES.filter((f) => features.includes(f));
  const parts = await Promise.all(
    selected.map((feature) => renderSnippet(snippetsDir, feature, 'web.module.ts.ejs', data))
  );
  const result = parts
    .filter(Boolean)
    .map((p) => p.trimEnd())
    .join('\n\n');
  return result ? result + '\n' : '';
}

/**
 * Builds the content for an App.tsx slot.
 */
export async function buildAppSnippets(
  snippetsDir: string,
  features: string[],
  data: object,
  section: 'imports' | 'react-imports' | 'external-imports' | 'hooks' | 'jsx'
): Promise<string> {
  const selected = APP_SNIPPET_FEATURES.filter((f) => features.includes(f));
  const parts = await Promise.all(
    selected.map((feature) => renderSnippet(snippetsDir, feature, `app.${section}.tsx.ejs`, data))
  );
  const trimmed = parts.map((p) => p.trimEnd()).filter(Boolean);
  if (trimmed.length === 0) return '';
  return trimmed.join('\n') + '\n';
}

type FileSnippetSpec = {
  feature: Feature;
  source: string;
  /** The source for Expo Modules API 2.0 code, set for files that depend on the API version. */
  v2Source?: string;
  dest: (data: FileSnippetData) => string;
  platform?: 'apple' | 'android';
};

const FILE_SNIPPET_SPECS: FileSnippetSpec[] = [
  {
    feature: 'View',
    source: 'view.swift.ejs',
    v2Source: 'view.v2.swift.ejs',
    dest: (d) => path.join('ios', `${d.project.viewName}.swift`),
    platform: 'apple',
  },
  {
    feature: 'View',
    source: 'view.kt.ejs',
    v2Source: 'view.v2.kt.ejs',
    dest: (d) =>
      path.join(
        'android',
        'src',
        'main',
        'java',
        ...d.project.package.split('.'),
        `${d.project.viewName}.kt`
      ),
    platform: 'android',
  },
  {
    feature: 'View',
    source: 'view.tsx.ejs',
    dest: (d) => path.join('src', `${d.project.viewName}.tsx`),
  },
  {
    feature: 'View',
    source: 'view.web.tsx.ejs',
    dest: (d) => path.join('src', `${d.project.viewName}.web.tsx`),
  },
  {
    feature: 'SharedObject',
    source: 'sharedObject.swift.ejs',
    v2Source: 'sharedObject.v2.swift.ejs',
    dest: (d) => path.join('ios', `${d.project.sharedObjectName}.swift`),
    platform: 'apple',
  },
  {
    feature: 'SharedObject',
    source: 'sharedObject.kt.ejs',
    v2Source: 'sharedObject.v2.kt.ejs',
    dest: (d) =>
      path.join(
        'android',
        'src',
        'main',
        'java',
        ...d.project.package.split('.'),
        `${d.project.sharedObjectName}.kt`
      ),
    platform: 'android',
  },
  {
    feature: 'SharedObject',
    source: 'sharedObject.ts.ejs',
    dest: (d) => path.join('src', `${d.project.sharedObjectName}.ts`),
  },
  {
    feature: 'SwiftUIView',
    source: 'view.swift.ejs',
    dest: (d) => path.join('ios', `${d.project.swiftUIViewName}.swift`),
    platform: 'apple',
  },
  {
    feature: 'SwiftUIView',
    source: 'view.tsx.ejs',
    dest: (d) => path.join('src', `${d.project.swiftUIViewName}.tsx`),
  },
  {
    feature: 'SwiftUIModifier',
    source: 'modifier.swift.ejs',
    dest: (d) => path.join('ios', `${d.project.swiftUIModifierName}.swift`),
    platform: 'apple',
  },
  {
    feature: 'SwiftUIModifier',
    source: 'modifiers.ts.ejs',
    dest: (d) => path.join('src', `${d.project.swiftUIModifierName}.ts`),
  },
  {
    feature: 'ComposeView',
    source: 'view.kt.ejs',
    dest: (d) =>
      path.join(
        'android',
        'src',
        'main',
        'java',
        ...d.project.package.split('.'),
        `${d.project.composeViewName}.kt`
      ),
    platform: 'android',
  },
  {
    feature: 'ComposeView',
    source: 'view.tsx.ejs',
    dest: (d) => path.join('src', `${d.project.composeViewName}.tsx`),
  },
  {
    feature: 'ComposeModifier',
    source: 'modifier.kt.ejs',
    dest: (d) =>
      path.join(
        'android',
        'src',
        'main',
        'java',
        ...d.project.package.split('.'),
        `${d.project.composeModifierName}.kt`
      ),
    platform: 'android',
  },
  {
    feature: 'ComposeModifier',
    source: 'modifiers.ts.ejs',
    dest: (d) => path.join('src', `${d.project.composeModifierName}.ts`),
  },
];

async function copySnippetsInternal(
  snippetsDir: string,
  features: string[],
  data: FileSnippetData,
  targetDir: string,
  filter: (spec: (typeof FILE_SNIPPET_SPECS)[0]) => boolean,
  writeFile: WriteFile
): Promise<void> {
  const selectedPlatforms: string[] = data.project.platforms;

  for (const spec of FILE_SNIPPET_SPECS) {
    if (!features.includes(spec.feature)) continue;
    if (spec.platform && !selectedPlatforms.includes(spec.platform)) continue;
    if (!filter(spec)) continue;

    const usesV2 = spec.platform && data.project.modulesApi[spec.platform] === 'v2';
    const source = (usesV2 && spec.v2Source) || spec.source;
    const template = await readSnippet(snippetsDir, spec.feature, source);
    if (!template) continue;

    const rendered = ejs.render(template, data);
    const destPath = path.join(targetDir, spec.dest(data));

    await writeFile(destPath, rendered);
  }
}

export const copyFileSnippets = (
  snippetsDir: string,
  features: string[],
  data: FileSnippetData,
  targetDir: string,
  writeFile: WriteFile = writeFileAsync
) => copySnippetsInternal(snippetsDir, features, data, targetDir, () => true, writeFile);

export const copyNativeFileSnippets = (
  snippetsDir: string,
  features: string[],
  data: FileSnippetData,
  targetDir: string,
  writeFile: WriteFile = writeFileAsync
) =>
  copySnippetsInternal(
    snippetsDir,
    features,
    data,
    targetDir,
    (spec) => !!spec.platform,
    writeFile
  );

export const copyWebFileSnippets = (
  snippetsDir: string,
  features: string[],
  data: FileSnippetData,
  targetDir: string,
  writeFile: WriteFile = writeFileAsync
) =>
  copySnippetsInternal(
    snippetsDir,
    features,
    data,
    targetDir,
    (spec) => spec.source.includes('.web.'),
    writeFile
  );
