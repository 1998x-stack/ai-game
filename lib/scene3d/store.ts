import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { validateWorkspacePath } from '@/lib/security/validation';
import { parseScene3D, starterScene3D, type Scene3D } from './model';

const FILENAME = 'scene3d.json';
const MAX_BYTES = 64_000;
const sha256 = (data: string) => crypto.createHash('sha256').update(data).digest('hex');

export class Scene3DConflictError extends Error {
  constructor() { super('3D scene changed in another tab; reload before saving'); }
}
function safeFile(root: string, name: string): string {
  const filename = validateWorkspacePath(name, root, true);
  // Also reject dangling symlinks (existsSync follows and hides them).
  try {
    if (fs.lstatSync(filename).isSymbolicLink()) throw new Error('Scene files cannot be symlinks');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return filename;
}
function readRaw(root: string): string | null {
  const filename = safeFile(root, FILENAME);
  if (!fs.existsSync(filename)) return null;
  if (!fs.lstatSync(filename).isFile()) throw new Error('Invalid 3D scene file type');
  if (fs.statSync(filename).size > MAX_BYTES) throw new Error('Scene exceeds size limit');
  return fs.readFileSync(filename, 'utf8');
}
export function loadScene3D(root: string): { scene: Scene3D; revision: string } {
  const raw = readRaw(root);
  return { scene: raw === null ? starterScene3D() : parseScene3D(JSON.parse(raw)),
    revision: sha256(raw ?? '') };
}
/** Exclusive lock + compare-and-swap + atomic rename avoids stale-tab lost updates. */
export function saveScene3D(root: string, raw: unknown, expected: string) {
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) {
    throw new Error('Scene revision must be a SHA-256 digest');
  }
  const scene = parseScene3D(raw);
  const data = JSON.stringify(scene, null, 2) + '\n';
  if (Buffer.byteLength(data, 'utf8') > MAX_BYTES) throw new Error('Scene exceeds size limit');
  const filename = safeFile(root, FILENAME);
  const lock = safeFile(root, 'scene3d.lock');
  let fd: number;
  try {
    fd = fs.openSync(lock, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Scene3DConflictError();
    throw error;
  }
  try {
    if (sha256(readRaw(root) ?? '') !== expected) throw new Scene3DConflictError();
    const temp = safeFile(root, 'scene3d.' + crypto.randomUUID() + '.tmp');
    try {
      fs.writeFileSync(temp, data, { flag: 'wx', mode: 0o600 });
      fs.renameSync(temp, filename);
    } finally {
      if (fs.existsSync(temp)) fs.rmSync(temp, { force: true });
    }
    return { scene, revision: sha256(data) };
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
/** Writes only the dedicated game output, never the agent's source files. */
export function writeScene3DPreview(root: string, html: string): void {
  const dir = validateWorkspacePath('output', root, true);
  if (!fs.existsSync(dir) || !fs.lstatSync(dir).isDirectory()) {
    throw new Error('Workspace output directory is unavailable');
  }
  const filename = safeFile(root, 'output/index.html');
  const temporary = safeFile(root, 'output/.scene3d-' + crypto.randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporary, html, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, filename);
  } finally {
    if (fs.existsSync(temporary)) fs.rmSync(temporary, { force: true });
  }
}
