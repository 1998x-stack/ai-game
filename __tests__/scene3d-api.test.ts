import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { starterScene3D } from '@/lib/scene3d/model';

vi.mock('@/lib/session/capability', () => ({ hasSessionCapability: vi.fn() }));
vi.mock('@/lib/workspace/manager', () => ({ getWorkspace: vi.fn(), restoreWorkspace: vi.fn() }));
import { hasSessionCapability } from '@/lib/session/capability';
import { getWorkspace } from '@/lib/workspace/manager';
import { GET, PUT, POST } from '@/app/api/scene3d/[sessionId]/route';

const sessionId = '73e2a765-b3de-41ef-baf6-ac107a6999ff';
const context = { params: { sessionId } };
const dirs: string[] = [];
function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-game-scene3d-api-'));
  dirs.push(root);
  fs.mkdirSync(path.join(root, 'output'));
  vi.mocked(getWorkspace).mockReturnValue({
    sessionId, workspacePath: root, createdAt: new Date(), lastActiveAt: new Date(),
  });
  return root;
}
function request(method: 'GET' | 'PUT' | 'POST', data?: unknown, origin?: string) {
  return new Request('http://localhost:3000/api/scene3d/' + sessionId, {
    method, headers: origin ? { Origin: origin, 'Content-Type': 'application/json' } : {},
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hasSessionCapability).mockReturnValue(true);
});
afterEach(() => dirs.splice(0).forEach(dir => fs.rmSync(dir, { recursive: true, force: true })));

describe('3D scene API', () => {
  it('requires a capability and same-origin writes', async () => {
    workspace();
    vi.mocked(hasSessionCapability).mockReturnValue(false);
    expect((await GET(request('GET'), context)).status).toBe(403);
    vi.mocked(hasSessionCapability).mockReturnValue(true);
    expect((await GET(request('GET'), { params: { sessionId: '../bad' } })).status).toBe(400);
    const current = await (await GET(request('GET'), context)).json();
    expect((await PUT(request('PUT', current), context)).status).toBe(403);
    expect((await POST(request('POST', current, 'https://attacker.invalid'), context)).status).toBe(403);
  });
  it('saves levels, builds preview and rejects stale editor snapshots', async () => {
    const root = workspace();
    const first = await (await GET(request('GET'), context)).json();
    expect(first.scene).toEqual(starterScene3D());
    const scene = { ...first.scene, title: 'Ship my level' };
    const savedRes = await PUT(request('PUT', { scene, revision: first.revision },
      'http://localhost:3000'), context);
    expect(savedRes.status).toBe(200);
    const saved = await savedRes.json();
    const conflict = await PUT(request('PUT', { scene, revision: first.revision },
      'http://localhost:3000'), context);
    expect(conflict.status).toBe(409);
    const built = await POST(request('POST', { scene, revision: saved.revision },
      'http://localhost:3000'), context);
    expect(built.status).toBe(200);
    const payload = await built.json();
    expect(payload.previewUrl).toContain('/api/preview/' + sessionId);
    expect(payload.buildId).toMatch(/^[a-f0-9-]{36}$/);
    const builtHtml = fs.readFileSync(path.join(root, 'output/index.html'), 'utf8');
    expect(builtHtml).toContain('data:text/javascript;base64,');
    expect(builtHtml).not.toContain('https://cdn.jsdelivr.net');
    expect(fs.existsSync(path.join(root, 'output/builds', payload.buildId, 'game.zip'))).toBe(true);
  });
  it('blocks an executable property from reaching the generated HTML', async () => {
    const root = workspace();
    const first = await (await GET(request('GET'), context)).json();
    const scene = { ...first.scene, objects: [
      { ...first.scene.objects[0], javascript: 'alert(1)' },
    ] };
    const response = await POST(request('POST', { scene, revision: first.revision },
      'http://localhost:3000'), context);
    expect(response.status).toBe(400);
    expect(fs.existsSync(path.join(root, 'output/index.html'))).toBe(false);
  });
});
