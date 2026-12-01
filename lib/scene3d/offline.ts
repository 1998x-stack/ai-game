import fs from 'fs';
import path from 'path';
import { compileScene3D } from './player';

/**
 * Compile a single-file game with the pinned Three.js r180 runtime embedded as
 * nested data: ESM modules. This works from file:// without npm, CDN or a server.
 *
 * three.module.min.js imports three.core.min.js once; rewrite that import to a
 * data URL before embedding the outer module as another data URL.
 */
export function compileScene3DOffline(scene: unknown): string {
  const vendorDir = path.join(process.cwd(), 'vendor');
  const core = fs.readFileSync(path.join(vendorDir, 'three-r180.core.min.js'));
  const moduleSource = fs.readFileSync(path.join(vendorDir, 'three-r180.module.min.js'), 'utf8');
  const relativeImport = 'from"./three.core.min.js"';
  if (moduleSource.split(relativeImport).length !== 3 ||
      !moduleSource.includes('SPDX-License-Identifier: MIT') ||
      !core.toString('utf8', 0, 160).includes('SPDX-License-Identifier: MIT')) {
    throw new Error('Pinned Three.js vendor runtime is missing or unexpected');
  }
  const inlinedModule = moduleSource.replaceAll(
    relativeImport, 'from"data:text/javascript;base64,' + core.toString('base64') + '"',
  );
  if (/from\s*['"]\.\/|import\s*['"]\.\/|https?:\/\//.test(inlinedModule.slice(0, 10000))) {
    throw new Error('Offline runtime contains an unexpected import');
  }
  const url = 'data:text/javascript;base64,' + Buffer.from(inlinedModule).toString('base64');
  const license = fs.readFileSync(path.join(vendorDir, 'THREE_LICENSE.txt'), 'utf8');
  const html = compileScene3D(scene, false, url);
  return html.replace('<!doctype html>', '<!doctype html>\n<!--\n' + license + '\n-->');
}
