import fs from 'node:fs';
import path from 'node:path';

import type { Feature } from './features';
import type { NativePlatform } from './prompts';

const asyncFunctionPattern = /(?:^|\s)AsyncFunction\s*\(/;
const functionPattern = /(?:^|\s)Function\s*\(/;
const eventsPattern = /(?:^|\s)Events\s*\(/;
const classPattern = /(?:^|\s)Class\s*\(/;
const classNamePattern = /Class\s*\((\w+)(?:\.self|::class)/;
// Swift form: `ExpoUIView(<Name>.self)`. Excludes Kotlin's generic form `ExpoUIView<...>(`.
const swiftUIViewPattern = /(?:^|\s)ExpoUIView\s*\(/;
// Kotlin form: `ExpoUIView<Props>("Name") { ... }`.
const composeViewPattern = /(?:^|\s)ExpoUIView\s*</;
const swiftUIModifierPattern = /ViewModifierRegistry\s*\.\s*register\s*\(/;
// Word boundary excludes `ViewModifierRegistry.register` from matching here.
const composeModifierPattern = /\bModifierRegistry\s*\.\s*register\s*\(/;
const jsAttributePattern = /@JS\b(\s*\()?/g;
// Match the declaration immediately after the `@JS` arguments, up to its body or the next member.
const jsMemberPattern =
  /^(?:\s+(?:@(?:\w+:)?\w+(?:\([^)]*\))?|[a-z]+))*?\s+(suspend\s+fun|func|fun|let|val|var)\b((?:(?!@JS\b)[^{])*)/;
// The `async` effect after the parameters of a Swift function.
const swiftAsyncPattern = /\)\s*async\b/;
const eventPropertyPattern = /@Event\b/;
// The `@ExpoModule` attribute and the name of the class it is on.
const expoModulePattern = /@ExpoModule\b(?:\s*\([^)]*\))?[\s\S]*?\b(?:class|object)\s+(\w+)/;
const expoModuleArgumentsStartPattern = /@ExpoModule\s*\(/;
// In the `@ExpoModule` arguments: the JS name as the first argument, or as the Kotlin `name`
// argument in any position.
const moduleNamePattern = /^\s*"([^"]*)"|\bname\s*=\s*"([^"]*)"/;
const nativeModuleNamePattern = /\bName\s*\(\s*["']([^"']+)["']\s*\)/;
// In the `@ExpoModule` arguments: the first class of `classes`, in a list or in Kotlin `arrayOf()`.
const moduleClassesPattern = /\bclasses\s*[:=]\s*(?:\[|arrayOf\s*\()\s*(\w+)(?:\.self|::class)/;
// In the `@ExpoModule` arguments: the `views` list, or Kotlin `arrayOf()`.
const moduleViewsPattern = /\bviews\s*[:=]\s*(?:\[|arrayOf\s*\()\s*\w/;
// Stop at the type name because a Kotlin props class can have no body.
const viewPropsPattern = /@ViewProps\b[^{]*?\b(?:struct|class)\s+\w+/g;
// A property with a closure type, which is a view event in a `@ViewProps` type.
const closurePropertyPattern =
  /\b(?:var|val|let)\s+\w+\s*:\s*(?:@\w+\s+)*\([^()]*\)\s*(?:async\s+)?(?:throws\s+)?->/;

const stringLiteralPattern = /"(?:\\.|[^"\\\n])*"/y;
// A comment, or a string literal, which is kept so that `/*` and `//` in it don't start a comment.
const stringOrCommentPattern = new RegExp(
  `(${stringLiteralPattern.source})|\\/\\*[\\s\\S]*?\\*\\/|\\/\\/.*$`,
  'gm'
);

const IGNORED_SEARCH_DIRS = new Set(['build', 'Pods', '.gradle', 'node_modules', 'DerivedData']);

export type DetectedFeatures = {
  features: Feature[];
  /**
   * Class name extracted from `Class(Name.self)`, `Class(Name::class)` or the `classes` of an
   * `@ExpoModule` annotation, or null.
   */
  sharedObjectName: string | null;
};

/**
 * Parses module definition content to detect features.
 */
export function detectFeaturesFromContent(content: string): DetectedFeatures {
  const lines = stripComments(content).split('\n');
  const features = new Set<Feature>();
  let sharedObjectName: string | null = null;

  type ViewBlockState = 'NOT_IN_VIEW' | 'WAITING_FOR_OPEN' | 'IN_VIEW';

  let braceDepth = 0;
  let viewBlockState: ViewBlockState = 'NOT_IN_VIEW';
  let viewBlockEntryBraceDepth = -1; // braceDepth when View block { was seen

  for (const line of lines) {
    const stripped = line.trim();
    if (!stripped) continue;

    // The DSL uses `Constant("name") { ... }` (singular) per snippet templates.
    // Match only at statement position to avoid false positives.
    if (/(?:^|\s)Constant\s*\(/.test(stripped)) {
      features.add('Constant');
    }
    // AsyncFunction must be checked before Function to avoid false positives.
    if (asyncFunctionPattern.test(stripped)) {
      features.add('AsyncFunction');
    } else if (functionPattern.test(stripped)) {
      features.add('Function');
    }

    // Require View( to be at the start of a statement or preceded by whitespace
    // to avoid false positives from UIView(, NSView(, ScrollView(, etc.
    if (/(?:^|\s)View\s*\(/.test(stripped)) {
      features.add('View');
      viewBlockState = 'WAITING_FOR_OPEN';
    }

    if (eventsPattern.test(stripped)) {
      if (viewBlockState === 'IN_VIEW') {
        features.add('ViewEvent');
      } else {
        features.add('Event');
      }
    }

    if (classPattern.test(stripped)) {
      features.add('SharedObject');
      // Extract: Class(MyName.self) or Class(MyName::class)
      const match = stripped.match(classNamePattern);
      if (match?.[1]) {
        sharedObjectName = match[1];
      }
    }

    // Compose check before SwiftUI: `ExpoUIView<` should not also fall through
    // to the SwiftUI pattern (which matches `ExpoUIView(`).
    if (composeViewPattern.test(stripped)) {
      features.add('ComposeView');
    } else if (swiftUIViewPattern.test(stripped)) {
      features.add('SwiftUIView');
    }

    // SwiftUI check before Compose: avoid `ViewModifierRegistry.register`
    // matching the more general `ModifierRegistry.register` pattern.
    if (swiftUIModifierPattern.test(stripped)) {
      features.add('SwiftUIModifier');
    } else if (composeModifierPattern.test(stripped)) {
      features.add('ComposeModifier');
    }

    // ── Update brace depth ───────────────────────────────────────────────
    const opens = (stripped.match(/\{/g) ?? []).length;
    const closes = (stripped.match(/\}/g) ?? []).length;
    braceDepth += opens - closes;

    // Transition from WAITING_FOR_OPEN to IN_VIEW once we see a { on this line.
    if (viewBlockState === 'WAITING_FOR_OPEN' && opens > 0) {
      viewBlockState = 'IN_VIEW';
      viewBlockEntryBraceDepth = braceDepth;
    }

    // Exit view block when depth drops below where it was when the block opened.
    if (viewBlockState === 'IN_VIEW' && braceDepth < viewBlockEntryBraceDepth) {
      viewBlockState = 'NOT_IN_VIEW';
      viewBlockEntryBraceDepth = -1;
    }
  }

  return { features: Array.from(features), sharedObjectName };
}

/**
 * Parses an Expo Modules API 2.0 module class to detect which features it uses. The view events
 * are detected from `viewSources`, the sources with the view props types.
 */
export function detectV2FeaturesFromContent(
  content: string,
  viewSources: string[] = []
): DetectedFeatures {
  const code = stripComments(content);
  const features = new Set<Feature>();
  for (const attribute of code.matchAll(jsAttributePattern)) {
    const start = attribute.index + attribute[0].length;
    const end = attribute[1] ? findClosingBracket(code, start, '(', ')') : start;
    const memberStart = attribute[1] ? end + 1 : end;
    const member = code.slice(memberStart).match(jsMemberPattern);
    if (!member) continue;
    const [, keyword, declaration = ''] = member;
    if (
      keyword === 'let' ||
      keyword === 'val' ||
      (keyword === 'var' &&
        isReadOnlySwiftProperty(code, declaration, memberStart + member[0].length))
    ) {
      features.add('Constant');
    } else if (
      keyword?.startsWith('suspend') ||
      (keyword === 'func' && swiftAsyncPattern.test(declaration))
    ) {
      features.add('AsyncFunction');
    } else if (keyword === 'func' || keyword === 'fun') {
      features.add('Function');
      if (keyword === 'func' && /(?:^|,)\s*\.withAsync\s*\(/.test(code.slice(start, end))) {
        features.add('AsyncFunction');
      }
    }
  }
  if (eventPropertyPattern.test(code)) {
    features.add('Event');
  }
  const moduleArguments = getExpoModuleArguments(code);
  if (moduleViewsPattern.test(moduleArguments)) {
    features.add('View');
    if (viewSources.some(hasViewEvent)) {
      features.add('ViewEvent');
    }
  }
  if (swiftUIModifierPattern.test(code)) {
    features.add('SwiftUIModifier');
  }
  const sharedObjectName = moduleArguments.match(moduleClassesPattern)?.[1] ?? null;
  if (sharedObjectName) {
    features.add('SharedObject');
  }
  return { features: Array.from(features), sharedObjectName };
}

// Swift uses `var` even for a computed property with only a getter.
function isReadOnlySwiftProperty(code: string, declaration: string, open: number): boolean {
  if (code[open] !== '{' || !/^\s+\w+\s*:\s*[^=\n{}]+\s*$/.test(declaration)) {
    return false;
  }
  const body = code.slice(open + 1, findClosingBracket(code, open + 1, '{', '}'));
  return !/\b(?:set|willSet|didSet|_modify)\s*(?:\(\w+\))?\s*\{/.test(body);
}

function hasViewEvent(content: string): boolean {
  const code = stripComments(content);
  return [...code.matchAll(viewPropsPattern)].some((match) => {
    const nameEnd = match.index + match[0].length;
    const open = code.indexOf('{', nameEnd);
    if (open < 0) return false;
    const suffix = code.slice(nameEnd, open).trim();
    if (
      suffix &&
      (!suffix.startsWith(':') || /\b(?:class|struct|object|interface|fun|val|var)\b/.test(suffix))
    ) {
      return false;
    }
    const bodyStart = open + 1;
    return closurePropertyPattern.test(
      code.slice(bodyStart, findClosingBracket(code, bodyStart, '{', '}'))
    );
  });
}

/**
 * Gets the index of the bracket that closes the block that starts at `start`. Skips the brackets
 * in string literals.
 */
function findClosingBracket(code: string, start: number, open: string, close: string): number {
  let depth = 1;
  for (let index = start; index < code.length; index++) {
    if (code[index] === '"') {
      stringLiteralPattern.lastIndex = index;
      index += (stringLiteralPattern.exec(code)?.[0].length ?? 1) - 1;
    } else if (code[index] === open) {
      depth++;
    } else if (code[index] === close && --depth === 0) {
      return index;
    }
  }
  return code.length;
}

export type DetectedExpoModule = {
  /** The JS name, which defaults to the class name. */
  name: string;
  /** The class name. */
  moduleName: string;
};

export function detectPublicModuleNameFromNativeContent(content: string): string | null {
  const moduleDefinitionIndex = content.indexOf('ModuleDefinition');
  if (moduleDefinitionIndex < 0) return null;
  return content.slice(moduleDefinitionIndex).match(nativeModuleNamePattern)?.[1] ?? null;
}

/**
 * Parses the names of an Expo Modules API 2.0 module class, or returns null when the content has
 * no `@ExpoModule` class.
 */
export function detectExpoModuleFromContent(content: string): DetectedExpoModule | null {
  const code = stripComments(content);
  const match = code.match(expoModulePattern);
  const moduleName = match?.[1];
  if (!moduleName || match?.index === undefined) {
    return null;
  }
  // On iOS, ModuleHolder prefers a nonempty Name(...) in the definition over the macro's name.
  const bodyStart = code.indexOf('{', match.index + match[0].length) + 1;
  if (bodyStart > 0 && code.includes('ModuleDefinition')) {
    const body = code.slice(bodyStart, findClosingBracket(code, bodyStart, '{', '}'));
    const name = detectPublicModuleNameFromNativeContent(body);
    if (name) return { name, moduleName };
  }
  const nameMatch = getExpoModuleArguments(code).match(moduleNamePattern);
  return { name: nameMatch?.[1] || nameMatch?.[2] || moduleName, moduleName };
}

function getExpoModuleArguments(code: string): string {
  const match = code.match(expoModuleArgumentsStartPattern);
  if (match?.index === undefined) {
    return '';
  }
  const start = match.index + match[0].length;
  return code.slice(start, findClosingBracket(code, start, '(', ')'));
}

function stripComments(content: string): string {
  return content.replace(stringOrCommentPattern, (_match, literal?: string) => literal ?? '');
}

/**
 * The native module sources of the module's existing native platform.
 */
export type NativeModuleSources = {
  /** The files to name in logs. */
  files: string[];
  /** The Expo Modules API 2.0 module class, or null for a Module DSL module. */
  expoModule: (DetectedExpoModule & { source: string }) | null;
  /** The source of the Module DSL definition. */
  moduleDefinition: string | null;
  /** The sources with the view props types of Expo Modules API 2.0 views. */
  viewSources: string[];
};

export async function findNativeModuleSources(
  moduleRoot: string,
  platform: NativePlatform
): Promise<NativeModuleSources> {
  const root =
    platform === 'apple' ? path.join(moduleRoot, 'ios') : path.join(moduleRoot, 'android', 'src');
  const ext = platform === 'apple' ? '.swift' : '.kt';
  const sources: NativeModuleSources = {
    files: [],
    expoModule: null,
    moduleDefinition: null,
    viewSources: [],
  };

  async function visit(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (IGNORED_SEARCH_DIRS.has(entry.name)) continue;
        if (
          platform === 'apple' &&
          (/^tests?$/i.test(entry.name) || entry.name.endsWith('Tests'))
        ) {
          continue;
        }
        if (
          platform === 'android' &&
          dir === root &&
          (entry.name === 'main' || /^(?:androidTest|test)(?:[A-Z]|$)/.test(entry.name))
        ) {
          continue;
        }
        await visit(file);
      } else if (entry.name.endsWith(ext)) {
        const source = stripComments(await fs.promises.readFile(file, 'utf8'));
        if (source.includes('@ViewProps')) sources.viewSources.push(source);

        const module =
          !sources.expoModule &&
          source.includes('@ExpoModule') &&
          detectExpoModuleFromContent(source);
        const definition = !sources.moduleDefinition && source.includes('ModuleDefinition');
        if (module) sources.expoModule = { ...module, source };
        if (definition) sources.moduleDefinition = source;
        if (module || definition) sources.files.push(file);
      }
    }
  }

  if (platform === 'android') {
    await visit(path.join(root, 'main'));
  }
  if (sources.files.length === 0) {
    await visit(root);
  }
  return sources;
}
