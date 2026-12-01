import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { storeBuildArtifact } from '@/lib/build/artifacts';

vi.mock('@/lib/session/capability', () => ({ hasSessionCapability: vi.fn() }));
vi.mock('@/lib/workspace/manager', () => ({ getWorkspace: vi.fn() }));

import { hasSessionCapability } from '@/lib/session/capability';
import { getWorkspace } from '@/lib/workspace/manager';
import { GET as latest } from '@/app/api/builds/[sessionId]/route';
import { GET as download } from '@/app/api/builds/[sessionId]/[buildId]/download/route';

const sessionId = '06bd42c1-4fbc-4fb9-b1e1-b6719b98a739';
const dirs: string[] = [];
function workspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-game-download-route-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'output'));
  vi.mocked(getWorkspace).mockReturnValue({
    sessionId, workspacePath: dir, createdAt: new Date(), lastActiveAt: new Date(),
  });
  return dir;
}
function context(buildId: string) { return { params: { sessionId, buildId } }; }
function url(buildId: string, format: string) {
  return new Request('http://localhost:3000/api/builds/' + sessionId + '/' + buildId +
    '/download?format=' + format);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hasSessionCapability).mockReturnValue(true);
});
afterEach(() => dirs.splice(0).forEach(dir => fs.rmSync(dir, { recursive: true, force: true })));

describe('versioned build download routes', () => {
  it('serves exact immutable HTML/ZIP as attachments with strict headers', async () => {
    const dir = workspace();
    const manifest = storeBuildArtifact(dir, '<!doctype html><title>Game 1</title>', '2d');
    const latestResponse = await latest(new Request('http://localhost:3000'), {
      params: { sessionId },
    });
    expect(latestResponse.status).toBe(200);
    expect((await latestResponse.json()).latest.buildId).toBe(manifest.buildId);
    const html = await download(url(manifest.buildId, 'html'), context(manifest.buildId));
    expect(html.status).toBe(200);
    expect(html.headers.get('Content-Disposition')).toContain('attachment;');
    expect(html.headers.get('Content-Security-Policy')).toBe('sandbox');
    expect(html.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await html.text()).toBe('<!doctype html><title>Game 1</title>');
    const zip = await download(url(manifest.buildId, 'zip'), context(manifest.buildId));
    expect(zip.headers.get('Content-Type')).toBe('application/zip');
    expect(Buffer.from(await zip.arrayBuffer()).readUInt32LE(0)).toBe(0x04034b50);
  });

  it('rejects missing capability, invalid IDs, invalid format and missing artifact', async () => {
    workspace();
    vi.mocked(hasSessionCapability).mockReturnValue(false);
    const id = '4fb1be85-8f80-48ef-8022-c889fe77c203';
    expect((await latest(new Request('http://localhost/'), { params: { sessionId } })).status)
      .toBe(403);
    expect((await download(url(id, 'html'), context(id))).status).toBe(403);
    vi.mocked(hasSessionCapability).mockReturnValue(true);
    expect((await download(url('../bad', 'html'), context('../bad'))).status).toBe(400);
    expect((await download(url(id, 'pdf'), context(id))).status).toBe(400);
    expect((await download(url(id, 'zip'), context(id))).status).toBe(404);
  });

  it('refuses corrupted HTML downloads instead of exposing damaged files', async () => {
    const dir = workspace();
    const manifest = storeBuildArtifact(dir, '<html>good</html>', '2d');
    fs.writeFileSync(path.join(dir, 'output/builds', manifest.buildId, 'index.html'), 'bad');
    const response = await download(url(manifest.buildId, 'html'), context(manifest.buildId));
    expect(response.status).toBe(409);
    expect((await response.json()).error).not.toContain(dir);
  });
});
