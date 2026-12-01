import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CONFIG } from '@/lib/config';
import { validateWorkspacePath } from '@/lib/security/validation';
import { zipFiles } from './zip';

export type GameEngine = '2d' | 'threejs';
export interface GameBuildManifest {
  schemaVersion: 1;
  buildId: string;
  engine: GameEngine;
  createdAt: string;
  htmlBytes: number;
  htmlSha256: string;
  offline: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = (value: Buffer) => crypto.createHash('sha256').update(value).digest('hex');

function workspaceFile(root: string, name: string): string {
  // The write validator also rejects existing symlink segments for downloads.
  return validateWorkspacePath(name, root, true);
}
function regularFile(root: string, name: string): string {
  const filename = workspaceFile(root, name);
  if (!fs.lstatSync(filename).isFile()) throw new Error('Build artifact is not a regular file');
  return filename;
}
function requireOutput(root: string): void {
  const output = workspaceFile(root, 'output');
  if (!fs.lstatSync(output).isDirectory()) throw new Error('Workspace output directory is unavailable');
}
function buildDir(root: string, buildId: string): string {
  if (!UUID.test(buildId)) throw new Error('Invalid build ID');
  return workspaceFile(root, 'output/builds/' + buildId);
}
function manifestFile(root: string, buildId: string): GameBuildManifest {
  const file = regularFile(root, 'output/builds/' + buildId + '/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8')) as GameBuildManifest;
  if (manifest.schemaVersion !== 1 || manifest.buildId !== buildId ||
      !/^[a-f0-9]{64}$/.test(manifest.htmlSha256) ||
      !Number.isSafeInteger(manifest.htmlBytes) || manifest.htmlBytes < 0 ||
      manifest.htmlBytes > CONFIG.build.maxHtmlBytes ||
      !['2d', 'threejs'].includes(manifest.engine)) {
    throw new Error('Invalid build manifest');
  }
  return manifest;
}

/** Materialize immutable, versioned HTML + ZIP from the exact successfully built HTML. */
export function storeBuildArtifact(
  root: string, html: string, engine: GameEngine, buildId = crypto.randomUUID(),
): GameBuildManifest {
  if (!UUID.test(buildId)) throw new Error('Invalid build ID');
  if (engine !== '2d' && engine !== 'threejs') throw new Error('Unknown game engine');
  requireOutput(root);
  const htmlBuffer = Buffer.from(html, 'utf8');
  if (!htmlBuffer.length || htmlBuffer.length > CONFIG.build.maxHtmlBytes) {
    throw new Error('HTML build exceeds size limit');
  }
  const manifest: GameBuildManifest = {
    schemaVersion: 1, buildId, engine, createdAt: new Date().toISOString(),
    htmlBytes: htmlBuffer.length, htmlSha256: digest(htmlBuffer),
    // 2D game scripts may still request external URLs at runtime.
    offline: engine === 'threejs',
  };
  const builds = workspaceFile(root, 'output/builds');
  fs.mkdirSync(builds, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(builds).isDirectory()) throw new Error('Invalid builds directory');
  const finalDir = buildDir(root, buildId);
  const stageDir = workspaceFile(root, 'output/builds/.staging-' + buildId);
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';
  const entries = [
    { name: 'index.html', data: htmlBuffer },
    { name: 'manifest.json', data: Buffer.from(manifestText) },
    { name: 'README.txt', data: Buffer.from(
      'AI Game Studio export\nOpen index.html in a current browser with WebGL enabled for 3D games.\n' +
      'The HTML and ZIP contain the same game build. No development server is required.\n',
    ) },
  ];
  if (engine === 'threejs') {
    entries.push({
      name: 'LICENSE-THREE.txt',
      data: fs.readFileSync(path.join(process.cwd(), 'vendor', 'THREE_LICENSE.txt')),
    });
  }
  const zip = zipFiles(entries);
  // The staging directory exists only during a single build and is atomically renamed.
  fs.mkdirSync(stageDir, { mode: 0o700 });
  try {
    fs.writeFileSync(path.join(stageDir, 'index.html'), htmlBuffer, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(path.join(stageDir, 'manifest.json'), manifestText, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(path.join(stageDir, 'game.zip'), zip, { flag: 'wx', mode: 0o600 });
    fs.writeFileSync(path.join(stageDir, 'game.zip.sha256'), digest(zip) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(stageDir, finalDir);
  } finally {
    if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
  }

  // A failed latest pointer update does not invalidate the immutable archive.
  const latest = workspaceFile(root, 'output/latest.json');
  const temp = workspaceFile(root, 'output/.latest-' + buildId + '.tmp');
  try {
    fs.writeFileSync(temp, manifestText, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, latest);
  } finally {
    if (fs.existsSync(temp)) fs.rmSync(temp, { force: true });
  }
  return manifest;
}

export function readLatestBuild(root: string): GameBuildManifest | null {
  requireOutput(root);
  const latest = workspaceFile(root, 'output/latest.json');
  if (!fs.existsSync(latest)) return null;
  if (!fs.lstatSync(latest).isFile()) throw new Error('Invalid latest build pointer');
  const pointer = JSON.parse(fs.readFileSync(latest, 'utf8')) as GameBuildManifest;
  if (!pointer.buildId || !UUID.test(pointer.buildId)) throw new Error('Invalid latest build ID');
  const actual = manifestFile(root, pointer.buildId);
  if (actual.htmlSha256 !== pointer.htmlSha256) throw new Error('Build manifest mismatch');
  return actual;
}

export function readBuildDownload(
  root: string, buildId: string, format: 'html' | 'zip',
): { content: Buffer; filename: string; mediaType: string } {
  requireOutput(root);
  if (!UUID.test(buildId)) throw new Error('Invalid build ID');
  const manifest = manifestFile(root, buildId);
  const name = format === 'html' ? 'index.html' : 'game.zip';
  const file = regularFile(root, 'output/builds/' + buildId + '/' + name);
  const stat = fs.statSync(file);
  if (stat.size > CONFIG.build.maxHtmlBytes + 5_000_000) throw new Error('Build file too large');
  const content = fs.readFileSync(file);
  if (format === 'html' &&
      (content.length !== manifest.htmlBytes || digest(content) !== manifest.htmlSha256)) {
    throw new Error('Built HTML failed integrity check');
  }
  if (format === 'zip') {
    const checksum = fs.readFileSync(
      regularFile(root, 'output/builds/' + buildId + '/game.zip.sha256'), 'utf8',
    ).trim();
    if (!/^[a-f0-9]{64}$/.test(checksum) || digest(content) !== checksum) {
      throw new Error('Built ZIP failed integrity check');
    }
  }
  return {
    content,
    filename: 'ai-game-' + buildId + '.' + (format === 'html' ? 'html' : 'zip'),
    mediaType: format === 'html' ? 'text/html; charset=utf-8' : 'application/zip',
  };
}
