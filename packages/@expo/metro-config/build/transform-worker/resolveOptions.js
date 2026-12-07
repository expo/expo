"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.shouldMinify = shouldMinify;
exports.resolveMinifierConfig = resolveMinifierConfig;
function isHermesEngine(options) {
    // NOTE: This has multiple inputs since we also use the `customTransformOptions.engine` option to indicate the Hermes engine.
    return (options.unstable_transformProfile === 'hermes-canary' ||
        options.unstable_transformProfile === 'hermes-stable');
}
function isBytecodeEnabled(options) {
    return options.customTransformOptions?.bytecode === '1';
}
function shouldMinify(options) {
    // If using Hermes + bytecode, then skip minification because the Hermes compiler will minify the code.
    if (isHermesEngine(options) && isBytecodeEnabled(options)) {
        return false;
    }
    return options.minify;
}
function resolveMinifierConfig(minifierConfig, options) {
    if (!isHermesEngine(options)) {
        return minifierConfig;
    }
    const compress = minifierConfig?.compress;
    if (compress === false) {
        return minifierConfig;
    }
    else if (compress != null &&
        typeof compress === 'object' &&
        compress.arrows !== undefined) {
        return minifierConfig;
    }
    // NOTE(@kitten): Prevent Terser from converting async object methods into async arrows after
    // Babel/noxcturnal Hermes workarounds have already run.
    return {
        ...minifierConfig,
        compress: {
            ...(compress != null && typeof compress === 'object' ? compress : undefined),
            arrows: false,
        },
    };
}
//# sourceMappingURL=resolveOptions.js.map