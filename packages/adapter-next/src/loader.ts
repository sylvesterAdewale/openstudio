import path from 'node:path';
import { fileIdFor } from './file-id.js';
import { instrument } from './instrument.js';

/** The slice of webpack's loader context this loader uses. Turbopack provides the same. */
type LoaderContext = {
  resourcePath: string;
  rootContext?: string;
  callback(error: Error | null, code?: string, map?: unknown): void;
};

/**
 * Dev-only webpack / Turbopack loader. It runs before SWC, adds `data-os` attributes, and
 * does nothing at all unless `OPENSTUDIO=1`.
 */
export default function openstudioLoader(this: LoaderContext, source: string, inputMap?: unknown) {
  const file = this.resourcePath;
  if (process.env.OPENSTUDIO !== '1' || file.includes('node_modules')) {
    this.callback(null, source, inputMap);
    return;
  }
  const root = this.rootContext ?? process.cwd();
  const result = instrument(source, fileIdFor(path.relative(root, file)), file);
  if (!result || result.count === 0) {
    this.callback(null, source, inputMap);
    return;
  }
  this.callback(null, result.code, result.map);
}
