import type { PluginItem } from '@babel/core';

/**
 * Returns the Flow config fragment to be composed into environment configs.
 * - `overrides`: flow-strip-types override (must precede class properties)
 * - `plugins`: flow-enums plugin
 */
export function getConfig(options: { disableFlowStripTypesTransform: boolean }) {
  return {
    overrides: (options.disableFlowStripTypesTransform
      ? []
      : [{ plugins: [require('@babel/plugin-transform-flow-strip-types')] as PluginItem[] }]) as {
      plugins: PluginItem[];
    }[],
    plugins: [[require('babel-plugin-transform-flow-enums')]] as PluginItem[],
  };
}
