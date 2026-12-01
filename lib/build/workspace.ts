import fs from 'fs';
import path from 'path';
import { getWorkspace } from '@/lib/workspace/manager';

/** Resolve an already-created session without granting access to other users. */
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
