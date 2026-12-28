import ejs from 'ejs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ALL_FEATURES, type Feature } from '../features';
import type { ModulesApiByPlatform } from '../modulesApi';
import { copyFileSnippets } from '../snippets';
import {
  buildAugmentedData,
  copyTemplateFiles,
  createSubstitutionData,
  getFilesAsync,
} from '../templateUtils';

const TEMPLATE_PATH = path.resolve(__dirname, '../../../expo-module-template');
const SNIPPETS_DIR = path.join(TEMPLATE_PATH, 'snippets');
const ANDROID_DIR = path.join('android', 'src', 'main', 'java', 'expo', 'modules', 'mymodule');
const roots: string[] = [];

function createData(
  features: Feature[],
  metadata: Parameters<typeof createSubstitutionData>[1] = null
) {
  return createSubstitutionData(
    {
      slug: 'my-module',
      name: 'MyModule',
      package: 'expo.modules.mymodule',
      platforms: ['apple', 'android', 'web'],
      features,
    },
    metadata
  );
}

const V2: ModulesApiByPlatform = { apple: 'v2', android: 'v2' };

async function render(
  features: Feature[],
  modulesApi: ModulesApiByPlatform
): Promise<{ read: (file: string) => string }> {
  const data = await buildAugmentedData(SNIPPETS_DIR, createData(features), modulesApi);
  const targetPath = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'create-expo-module-'));
  roots.push(targetPath);
  await copyTemplateFiles(TEMPLATE_PATH, targetPath, data, {
    platforms: data.project.platforms,
    moduleType: 'local',
  });
  await copyFileSnippets(SNIPPETS_DIR, features, data, targetPath);
  return { read: (file) => fs.readFileSync(path.join(targetPath, file), 'utf8') };
}

afterAll(async () => {
  await Promise.all(roots.map((root) => fs.promises.rm(root, { recursive: true, force: true })));
});

describe('Expo Modules API 2.0 module', () => {
  it('declares the module members with the Expo Modules API 2.0', async () => {
    const { read } = await render(['Constant', 'Function', 'AsyncFunction', 'Event'], V2);

    const swift = read('ios/MyModule.swift');
    expect(swift).toContain('@ExpoModule("MyModule")');
    expect(swift).toContain('@Event("onChange")');
    expect(swift).toContain('onChange(ChangeEventPayload(value: value))');
    expect(swift).not.toContain('ModuleDefinition');

    const kotlin = read(path.join(ANDROID_DIR, 'MyModule.kt'));
    expect(kotlin).toContain('@ExpoModule("MyModule")');
    expect(kotlin).toContain('import io.github.expo.modules.v2.JS');
    expect(kotlin).toContain('@Event(name = "onChange")');
    expect(kotlin).toContain('suspend fun setValueAsync');
    expect(kotlin).not.toContain('ModuleDefinition');
  });

  it('imports only the Kotlin annotations that the selected features use', async () => {
    const kotlin = (await render([], V2)).read(path.join(ANDROID_DIR, 'MyModule.kt'));
    expect(kotlin).toContain('import io.github.expo.modules.v2.ExpoModule');
    expect(kotlin).not.toContain('import io.github.expo.modules.v2.JS');
    expect(kotlin).not.toContain('import io.github.expo.modules.v2.Event');
  });

  it('exposes the shared object class through the module annotation', async () => {
    const { read } = await render(['SharedObject'], V2);

    expect(read('ios/MyModule.swift')).toContain(
      '@ExpoModule("MyModule", classes: [MyModuleSharedObject.self])'
    );
    expect(read('ios/MyModule.swift')).not.toContain('Class(');
    expect(read('ios/MyModuleSharedObject.swift')).toContain('@SharedObject');
    expect(read(path.join(ANDROID_DIR, 'MyModule.kt'))).toContain(
      '@ExpoModule("MyModule", classes = [MyModuleSharedObject::class])'
    );
    expect(read(path.join(ANDROID_DIR, 'MyModuleSharedObject.kt'))).toContain('@ExpoSharedObject');
  });

  it('lets autolinking discover Expo Modules API 2.0 modules on both platforms', async () => {
    const { read } = await render(['Function'], V2);

    expect(read('android/build.gradle')).toContain('v2 true');
    expect(JSON.parse(read('expo-module.config.json'))).toEqual({
      platforms: ['apple', 'android', 'web'],
    });
  });

  it('defines the views with the Expo Modules API 2.0', async () => {
    const { read } = await render(['View'], V2);

    expect(read('ios/MyModule.swift')).toContain(
      '@ExpoModule("MyModule", views: [MyModuleView.self])'
    );
    expect(read('ios/MyModuleView.swift')).toContain(
      '@ExpoView<MyModuleViewProps>\npublic final class MyModuleView: ExpoNativeView'
    );
    expect(read(path.join(ANDROID_DIR, 'MyModule.kt'))).toContain(
      '@ExpoModule("MyModule", views = [MyModuleView::class])'
    );
    expect(read(path.join(ANDROID_DIR, 'MyModuleView.kt'))).toContain(
      'class MyModuleView(context: Context) : ExpoNativeView<MyModuleViewProps>(context)'
    );
    expect(read('src/MyModuleView.tsx')).toContain("requireNativeView('MyModule')");
  });

  it('renders each platform with its own Expo Modules API version', async () => {
    const { read } = await render(['View', 'ViewEvent'], { apple: 'v2', android: 'v1' });

    expect(read('ios/MyModuleView.swift')).toContain('var onTap: () -> Void');
    expect(read('ios/MyModuleView.swift')).toContain('props.onTap()');
    const kotlin = read(path.join(ANDROID_DIR, 'MyModule.kt'));
    expect(kotlin).toContain('View(MyModuleView::class)');
    expect(kotlin).toContain('Events("onTap")');
    expect(read(path.join(ANDROID_DIR, 'MyModuleView.kt'))).toContain('EventDispatcher');
    expect(read('android/build.gradle')).not.toContain('v2 true');
    expect(JSON.parse(read('expo-module.config.json'))).toEqual({
      platforms: ['apple', 'android', 'web'],
      android: { modules: ['expo.modules.mymodule.MyModule'] },
    });
  });

  it('registers the SwiftUI modifiers when the module is created', async () => {
    const swift = (await render(['SwiftUIModifier'], V2)).read('ios/MyModule.swift');

    expect(swift).toContain('import ExpoUI');
    expect(swift).toMatch(
      /public override func didCreate\(\) \{\n\s+ViewModifierRegistry\.register\("myModuleSwiftUIModifier", MyModuleSwiftUIModifier\.self\)/
    );
    expect(swift).toContain('ViewModifierRegistry.unregister("myModuleSwiftUIModifier")');
  });
});

// Older CLI releases download the latest template for their SDK. They render the template files
// and the snippets they know without the values that this version adds, so these values must be
// optional in those files.
describe('older CLI releases', () => {
  it('render the template files and snippets without the Expo Modules API versions', async () => {
    const metadata = {
      version: '0.1.0',
      description: 'My module',
      author: 'Me',
      license: 'MIT',
      repo: 'https://github.com/me/my-module',
    };
    const data = await buildAugmentedData(SNIPPETS_DIR, createData([...ALL_FEATURES], metadata), {
      apple: 'v1',
      android: 'v1',
    });
    const { modulesApi, ...olderCliProject } = data.project;
    // `viewSnippets` is the slot of the module snippets.
    const currentData = { ...data, viewSnippets: '' };
    const olderCliData = { ...currentData, project: olderCliProject };

    const snippets = (await getFilesAsync(SNIPPETS_DIR))
      .filter((file) => !file.startsWith(`v2${path.sep}`) && !file.includes('.v2.'))
      .map((file) => path.join('snippets', file));
    const files = [...(await getFilesAsync(TEMPLATE_PATH)), ...snippets];
    for (const file of files) {
      const template = fs.readFileSync(path.join(TEMPLATE_PATH, file), 'utf8');
      expect(ejs.render(template, olderCliData)).toBe(ejs.render(template, currentData));
    }
  });
});
