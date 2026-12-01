import fs from 'fs';
import path from 'path';
import { CONFIG } from '@/lib/config';
import { getWorkspace } from '@/lib/workspace/manager';
import { hasSessionCapability } from '@/lib/session/capability';
import { readLatestBuild } from '@/lib/build/artifacts';

export function findBuildWorkspace(sessionId: string): string | null {
  const active = getWorkspace(sessionId);
  if (active) return active.workspacePath;
  const root = path.join(process.cwd(), 'user_space', sessionId);
  try {
    if (!fs.lstatSync(root).isDirectory() ||
        !fs.lstatSync(path.join(root, 'agent.md')).isFile()) return null;
    return root;
  } catch { return null; }
}

export async function GET(_request: Request, { params }: { params: { sessionId: string } }) {
  if (!CONFIG.validation.uuidPattern.test(params.sessionId)) {
    return Response.json({ error: 'Invalid session ID' }, { status: 400 });
  }
  if (!hasSessionCapability(params.sessionId)) {
    return Response.json({ error: 'Session capability required' }, { status: 403 });
  }
  const root = findBuildWorkspace(params.sessionId);
  if (!root) return Response.json({ error: 'Session not found' }, { status: 404 });
  try {
    return Response.json({ latest: readLatestBuild(root) }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return Response.json({ error: 'Unable to load build metadata' }, { status: 500 });
  }
}
