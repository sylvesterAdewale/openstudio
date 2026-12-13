export { applyOp, type ApplyOptions } from './apply.js';
export { extractPlan, type Carried } from './extract.js';
export { attributeValue, describeProps, requiredProps, textPropOf } from './component-props.js';
export { fileIdFor, hashContent } from './hash.js';
export {
  motionProps,
  readAnimations,
  setAnimation,
  staggerTargets,
  type EmitContext,
  type ReadResult,
} from './motion.js';
export { instrument, type Instrumented } from './instrument.js';
export { SCROLL_COMPONENT, SCROLL_FILE, scrollImport } from './scroll.js';
export {
  addProvider,
  findProvider,
  PROVIDER_COMPONENT,
  PROVIDER_FILE,
  removeProvider,
  usesMotion,
} from './provider.js';
export {
  addPresetSplice,
  newPresetsFile,
  printPreset,
  readPresets,
  type PresetFile,
} from './presets.js';
export {
  allNodes,
  findByPath,
  findByStart,
  findParent,
  parseSource,
  type NextAttribute,
  type NextComponent,
  type NextNode,
  type NextSourceTree,
  type Slot,
} from './parse.js';
export { escapeJsxText, printAttribute, printLiteral, printNewNode } from './print.js';
export {
  buildInstanceIndex,
  resolveImport,
  type InstanceIndex,
  type InstanceSite,
} from './instances.js';
export { resolveDom, resolveStaticInstance, type DomSource } from './resolve-dom.js';
export { commitSplices, renameWithRetry, resolveWritable, type Committed } from './write.js';
export { configSnippet, LOADER, newConfig, patchConfig } from './config.js';
