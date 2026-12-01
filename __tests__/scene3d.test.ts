import { afterEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { compileScene3D } from '@/lib/scene3d/player';
import { parseScene3D, starterScene3D } from '@/lib/scene3d/model';
import { loadScene3D, saveScene3D, Scene3DConflictError, writeScene3DPreview } from '@/lib/scene3d/store';

const cleanup: string[] = [];
function root() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-game-scene3d-'));
  cleanup.push(directory);
  fs.mkdirSync(path.join(directory, 'output'));
  return directory;
}
afterEach(() => cleanup.splice(0).forEach(dir => fs.rmSync(dir, { recursive: true, force: true })));

describe('Three.js scene contract', () => {
  it('ships a playable starter level with exactly one spawn and goal', () => {
    const scene = parseScene3D(starterScene3D());
    expect(scene.objects).toHaveLength(6);
    expect(scene.objects.filter(obj => obj.role === 'spawn')).toHaveLength(1);
    expect(scene.objects.filter(obj => obj.role === 'goal')).toHaveLength(1);
  });
  it('rejects untrusted scripts, URLs, NaN, duplicate IDs and multiple spawns', () => {
    const scene = starterScene3D();
    expect(() => parseScene3D({ ...scene, script: 'alert(1)' })).toThrow('unknown field');
    expect(() => parseScene3D({ ...scene, objects: [
      { ...scene.objects[0], url: 'https://evil.invalid' },
    ] })).toThrow('unknown field');
    expect(() => parseScene3D({ ...scene, objects: [
      { ...scene.objects[0], position: [Infinity, 0, 0] },
    ] })).toThrow('finite');
    expect(() => parseScene3D({ ...scene, objects: [scene.objects[0], scene.objects[0]] }))
      .toThrow('duplicate');
    expect(() => parseScene3D({ ...scene, objects: [
      scene.objects[0], { ...scene.objects[0], id: 'spawn2' },
    ] })).toThrow('Only one player');
    expect(() => parseScene3D({ ...scene, objects: Array(81).fill(scene.objects[0]) }))
      .toThrow('at most 80');
  });
  it('exports inert JSON, a pinned Three.js module, and a playable movement loop', () => {
    const scene = starterScene3D();
    scene.title = '</script><script>alert(1)</script>';
    scene.objects[0].name = '</script><script>alert(1)</script>';
    const html = compileScene3D(scene);
    expect(html).not.toContain('</script><script>alert(1)</script>');
    expect(html).toContain('three@0.180.0/build/three.module.js');
    expect(html).toContain('requestAnimationFrame(tick)');
    expect(html).toContain('Reach the purple goal');
    expect(compileScene3D(scene, true)).toContain('EDIT MODE');
    expect(html).toContain('<canvas id="gameCanvas"');
  });
});

describe('3D scene persistence', () => {
  it('keeps GET read-only; saves via CAS; rejects a stale tab', () => {
    const directory = root();
    const first = loadScene3D(directory);
    expect(fs.existsSync(path.join(directory, 'scene3d.json'))).toBe(false);
    const updated = { ...first.scene, title: 'Edited level' };
    const stored = saveScene3D(directory, updated, first.revision);
    expect(stored.revision).not.toBe(first.revision);
    expect(loadScene3D(directory).scene.title).toBe('Edited level');
    expect(() => saveScene3D(directory, first.scene, first.revision))
      .toThrow(Scene3DConflictError);
  });
  it('rejects a locked scene and symlink file target', () => {
    const directory = root();
    const first = loadScene3D(directory);
    fs.writeFileSync(path.join(directory, 'scene3d.lock'), 'lock');
    expect(() => saveScene3D(directory, first.scene, first.revision))
      .toThrow(Scene3DConflictError);
    fs.rmSync(path.join(directory, 'scene3d.lock'));
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-game-external-'));
    cleanup.push(other);
    fs.symlinkSync(path.join(other, 'out'), path.join(directory, 'scene3d.json'));
    expect(() => saveScene3D(directory, first.scene, first.revision)).toThrow();
    expect(fs.existsSync(path.join(other, 'out'))).toBe(false);
  });
  it('writes preview atomically and does not follow symlinks', () => {
    const directory = root();
    writeScene3DPreview(directory, '<!doctype html><title>Game</title>');
    expect(fs.readFileSync(path.join(directory, 'output/index.html'), 'utf8'))
      .toContain('<title>Game</title>');
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-game-preview-outside-'));
    cleanup.push(other);
    fs.rmSync(path.join(directory, 'output/index.html'));
    fs.symlinkSync(path.join(other, 'secret'), path.join(directory, 'output/index.html'));
    expect(() => writeScene3DPreview(directory, 'secret')).toThrow();
    expect(fs.existsSync(path.join(other, 'secret'))).toBe(false);
  });
});
