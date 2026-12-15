import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * @typedef {object} IosProduct
 * @property {string} name
 * @property {boolean} [sourceOnly]
 * @property {boolean} [headersXCFramework]
 * @property {boolean} [publishAbiDescriptor]
 * @property {{ script: string, output: string }} [customBuild]
 * @property {{ productName: string, variants?: { name: string }[] }[]} [spmPackages]
 *
 * @typedef {{ productName: string, directory: string, label: string }} SpmDependency
 */

const FLAVORS = ['debug', 'release'];

export function readPublishedIosProducts(packageRoot = process.cwd()) {
  const configPath = path.join(packageRoot, 'spm.config.json');
  if (!fs.existsSync(configPath)) return null;
  /** @type {{ publishPrebuilds?: boolean, products?: IosProduct[] }} */
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (config.publishPrebuilds !== true) return null;
  return (config.products ?? []).filter((product) => product.sourceOnly !== true);
}

/** The rule of tools/src/prebuilds/SPMIdentifier.ts, which names the variant's build directory. */
const SAFE_SPM_IDENTIFIER = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,127}$/;

/**
 * @param {string} productName
 * @param {unknown} name
 */
function assertSpmVariantName(productName, name) {
  if (typeof name === 'string' && SAFE_SPM_IDENTIFIER.test(name) && !name.includes('..')) return;
  throw new Error(
    `The ${productName} SPM dependency declares the variant name ${JSON.stringify(name)} in spm.config.json, ` +
      `which cannot name a directory. Its prebuilds are staged and published under ${productName}-<variant name>, ` +
      `so the name must match ${SAFE_SPM_IDENTIFIER} and hold no "..". Rename the variant in spm.config.json.`
  );
}

/**
 * Each SPM dependency build to publish: the default one, staged at `xcframeworks/<product>`, and
 * each variant, staged at `xcframeworks/<product>-<variant>/<product>`. Both publish to
 * `spm-deps/<directory>`.
 * @param {IosProduct[]} products
 */
function getSpmDependencies(products) {
  /** @type {Map<string, SpmDependency>} */
  const dependencies = new Map();
  for (const product of products) {
    if (product.customBuild) continue;
    for (const { productName, variants = [] } of product.spmPackages ?? []) {
      dependencies.set(productName, { productName, directory: productName, label: productName });
      for (const { name } of variants) {
        assertSpmVariantName(productName, name);
        const directory = `${productName}-${name}`;
        dependencies.set(directory, { productName, directory, label: `${productName} ${name}` });
      }
    }
  }
  return [...dependencies.values()];
}

/**
 * @param {string} packageRoot
 * @param {SpmDependency} dependency
 * @param {string} flavor
 */
function rawSpmDependencyPath(packageRoot, { productName, directory }, flavor) {
  return path.join(
    packageRoot,
    '.expo-prebuild/output',
    flavor,
    'xcframeworks',
    directory === productName ? '' : directory,
    `${productName}.xcframework`
  );
}

/**
 * @param {string} root
 * @param {SpmDependency} dependency
 * @param {string} flavor
 */
function publishedSpmDependencyPath(root, { productName, directory }, flavor) {
  return path.join(root, 'spm-deps', directory, flavor, `${productName}.xcframework`);
}

/** @param {IosProduct} product */
function getFlavors(product) {
  const headers = product.headersXCFramework === true ? ['headers'] : [];
  if (!product.customBuild) return [...FLAVORS, ...headers];
  // CocoaPods precompiled mode, including released autolinking versions, picks up any
  // `<flavor>/xcframeworks/<Product>.tar.gz` but cannot consume a pod that vendors its own
  // xcframework, so a custom-build product publishes its headers only.
  if (headers.length === 0) {
    throw new Error(
      `${product.name} has a customBuild, and a custom-build product publishes only its headers ` +
        'XCFramework, so it needs "headersXCFramework": true in spm.config.json. Set it, or ' +
        'remove "publishPrebuilds" to stop publishing prebuilds for this package.'
    );
  }
  return headers;
}

/**
 * @param {string} packageRoot
 * @param {IosProduct} product
 * @param {string} flavor
 * @param {string} root
 */
function expectedPaths(packageRoot, product, flavor, root) {
  const directory = path.join(packageRoot, root, flavor, 'xcframeworks');
  const name = flavor === 'headers' ? `${product.name}Headers` : product.name;
  return {
    directory,
    name,
    framework: path.join(directory, `${name}.xcframework`),
    tarball: path.join(directory, `${name}.tar.gz`),
  };
}

const ABI_FILE = 'arm64-apple-ios-simulator.abi.json';

/**
 * @param {string} packageRoot
 * @param {IosProduct} product
 */
function abiPaths(packageRoot, product) {
  const { framework } = expectedPaths(packageRoot, product, 'release', '.expo-prebuild/output');
  return {
    raw: path.join(
      framework,
      'ios-arm64_x86_64-simulator',
      `${product.name}.framework`,
      'Modules',
      `${product.name}.swiftmodule`,
      ABI_FILE
    ),
    staged: path.join(packageRoot, 'prebuilds/abi', product.name, ABI_FILE),
  };
}

/**
 * @param {string} directory
 * @param {string} description
 */
function requireDirectory(directory, description) {
  let stat;
  try {
    stat = fs.statSync(directory);
  } catch {}
  if (!stat?.isDirectory()) throw new Error(`${description} is missing: ${directory}`);
  if (!fs.existsSync(path.join(directory, 'Info.plist'))) {
    throw new Error(`${description} has no Info.plist: ${directory}`);
  }
}

/**
 * @param {string} directory
 * @param {string} description
 */
function requireRawXCFramework(directory, description) {
  try {
    requireDirectory(directory, description);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw new Error(
      `${error.message}\nRun \`et prebuild-package-for-publish\` in this package to rebuild the prebuilds.`
    );
  }
}

export function validateRawIosPrebuilds(packageRoot = process.cwd()) {
  const products = readPublishedIosProducts(packageRoot);
  if (!products) return false;
  for (const product of products) {
    for (const flavor of getFlavors(product)) {
      const { framework } = expectedPaths(packageRoot, product, flavor, '.expo-prebuild/output');
      requireRawXCFramework(framework, `${product.name} ${flavor} XCFramework`);
    }
    if (product.publishAbiDescriptor === true) {
      const { raw } = abiPaths(packageRoot, product);
      if (!fs.statSync(raw, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(
          `${product.name} release ABI file is missing: ${raw}\n` +
            'Run `et prebuild-package-for-publish` in this package to rebuild the prebuilds.'
        );
      }
    }
  }
  for (const dependency of getSpmDependencies(products)) {
    for (const flavor of FLAVORS) {
      requireRawXCFramework(
        rawSpmDependencyPath(packageRoot, dependency, flavor),
        `${dependency.label} ${flavor} SPM dependency XCFramework`
      );
    }
  }
  return true;
}

export function validatePublishedIosPrebuilds(packageRoot = process.cwd()) {
  const products = readPublishedIosProducts(packageRoot);
  if (!products) return false;
  for (const product of products) {
    for (const flavor of getFlavors(product)) {
      const { name, tarball } = expectedPaths(packageRoot, product, flavor, 'prebuilds/output');
      if (!fs.statSync(tarball, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`${product.name} ${flavor} publish tarball is missing: ${tarball}`);
      }
      const listing = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' });
      if (listing.status !== 0) {
        throw new Error(`Invalid publish tarball ${tarball}: ${listing.stderr.trim()}`);
      }
      const frameworkPrefix = `${name}.xcframework/`;
      if (!listing.stdout.split('\n').some((entry) => entry.startsWith(frameworkPrefix))) {
        throw new Error(`${tarball} does not contain ${name}.xcframework`);
      }
    }
    if (product.publishAbiDescriptor === true) {
      const { staged } = abiPaths(packageRoot, product);
      if (!fs.statSync(staged, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`${product.name} ABI file is missing: ${staged}`);
      }
    }
  }
  for (const dependency of getSpmDependencies(products)) {
    for (const flavor of FLAVORS) {
      requireDirectory(
        publishedSpmDependencyPath(path.join(packageRoot, 'prebuilds'), dependency, flavor),
        `${dependency.label} ${flavor} published SPM dependency XCFramework`
      );
    }
  }
  return true;
}

/**
 * @param {string} [packageRoot]
 * @param {(command: string, args: string[], options: { encoding: 'utf8' }) => { status: number | null, stderr: string }} [runTar]
 */
export function stageIosPrebuilds(packageRoot = process.cwd(), runTar = spawnSync) {
  const stagingRoot = path.join(packageRoot, 'prebuilds');
  const products = readPublishedIosProducts(packageRoot);
  if (!products) {
    // Output staged before the package stopped publishing prebuilds would still be packed.
    if (fs.existsSync(path.join(packageRoot, 'spm.config.json'))) {
      fs.rmSync(stagingRoot, { recursive: true, force: true });
    }
    return false;
  }
  validateRawIosPrebuilds(packageRoot);
  fs.rmSync(stagingRoot, { recursive: true, force: true });
  for (const product of products) {
    for (const flavor of getFlavors(product)) {
      const raw = expectedPaths(packageRoot, product, flavor, '.expo-prebuild/output');
      const staged = expectedPaths(packageRoot, product, flavor, 'prebuilds/output');
      fs.mkdirSync(staged.directory, { recursive: true });
      const result = runTar(
        'tar',
        ['-czf', staged.tarball, '-C', raw.directory, `${raw.name}.xcframework`],
        { encoding: 'utf8' }
      );
      if (result.status !== 0) {
        throw new Error(`Failed to create ${staged.tarball}: ${result.stderr.trim()}`);
      }
    }
    if (product.publishAbiDescriptor === true) {
      const { raw, staged } = abiPaths(packageRoot, product);
      fs.mkdirSync(path.dirname(staged), { recursive: true });
      fs.copyFileSync(raw, staged);
    }
  }
  for (const dependency of getSpmDependencies(products)) {
    for (const flavor of FLAVORS) {
      const source = rawSpmDependencyPath(packageRoot, dependency, flavor);
      const destination = publishedSpmDependencyPath(stagingRoot, dependency, flavor);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.cpSync(source, destination, { recursive: true });
    }
  }
  validatePublishedIosPrebuilds(packageRoot);
  return true;
}
