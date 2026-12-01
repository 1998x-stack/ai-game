/** Declarative, bounded Three.js level data. No scripts, asset URLs, or arbitrary HTML. */
export type Shape3D = 'box' | 'sphere' | 'cylinder';
export type Role3D = 'decoration' | 'obstacle' | 'spawn' | 'goal';
export type Vector3D = [number, number, number];
export interface SceneObject3D {
  id: string;
  name: string;
  shape: Shape3D;
  role: Role3D;
  position: Vector3D;
  rotation: Vector3D; // degrees
  scale: Vector3D;
  color: string;
}
export interface Scene3D {
  schemaVersion: 1;
  title: string;
  objects: SceneObject3D[];
}
export const MAX_SCENE_OBJECTS = 80;
const identifier = /^[a-z][a-z0-9_-]{0,63}$/i;
const hexColor = /^#[0-9a-f]{6}$/i;

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(label + ' must be an object');
  }
  return value as Record<string, unknown>;
}
function exactKeys(value: Record<string, unknown>, expected: readonly string[], label: string) {
  for (const key of Object.keys(value)) {
    if (!expected.includes(key)) throw new Error(label + ': unknown field ' + key);
  }
}
function printable(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max ||
      /[\u0000-\u001f\u007f]/.test(value)) throw new Error(label + ' requires printable text (max ' + max + ')');
  return value;
}
function vector(value: unknown, label: string, min: number, max: number): Vector3D {
  if (!Array.isArray(value) || value.length !== 3 ||
      !value.every(n => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max)) {
    throw new Error(label + ' must contain three finite numbers in [' + min + ', ' + max + ']');
  }
  return [value[0], value[1], value[2]];
}
export function parseScene3D(raw: unknown): Scene3D {
  const scene = record(raw, 'scene');
  exactKeys(scene, ['schemaVersion', 'title', 'objects'], 'scene');
  if (scene.schemaVersion !== 1) throw new Error('Unsupported 3D scene schema');
  if (!Array.isArray(scene.objects) || scene.objects.length > MAX_SCENE_OBJECTS) {
    throw new Error('A level supports at most ' + MAX_SCENE_OBJECTS + ' objects');
  }
  const ids = new Set<string>();
  let spawns = 0;
  let goals = 0;
  const objects = scene.objects.map((item: unknown, index: number): SceneObject3D => {
    const label = 'objects[' + index + ']';
    const object = record(item, label);
    exactKeys(object, ['id','name','shape','role','position','rotation','scale','color'], label);
    if (typeof object.id !== 'string' || !identifier.test(object.id) || ids.has(object.id)) {
      throw new Error(label + ' has a duplicate or invalid ID');
    }
    ids.add(object.id);
    if (!['box','sphere','cylinder'].includes(String(object.shape))) {
      throw new Error(label + ': invalid shape');
    }
    if (!['decoration','obstacle','spawn','goal'].includes(String(object.role))) {
      throw new Error(label + ': invalid role');
    }
    if (object.role === 'spawn') spawns++;
    if (object.role === 'goal') goals++;
    if (typeof object.color !== 'string' || !hexColor.test(object.color)) {
      throw new Error(label + ': color must be #RRGGBB');
    }
    return {
      id: object.id,
      name: printable(object.name, label + '.name', 64),
      shape: object.shape as Shape3D,
      role: object.role as Role3D,
      position: vector(object.position, label + '.position', -50, 50),
      rotation: vector(object.rotation, label + '.rotation', -180, 180),
      scale: vector(object.scale, label + '.scale', 0.25, 12),
      color: object.color.toLowerCase(),
    };
  });
  if (spawns > 1 || goals > 1) throw new Error('Only one player spawn and one goal are allowed');
  return { schemaVersion: 1, title: printable(scene.title, 'title', 100), objects };
}

export function starterScene3D(): Scene3D {
  return {
    schemaVersion: 1,
    title: 'First 3D Adventure',
    objects: [
      { id: 'spawn_1', name: 'Player Spawn', shape: 'cylinder', role: 'spawn',
        position: [-6, 0.2, 0], rotation: [0, 0, 0], scale: [0.8, 0.3, 0.8], color: '#38bdf8' },
      { id: 'goal_1', name: 'Finish Portal', shape: 'cylinder', role: 'goal',
        position: [6, 0.8, 0], rotation: [0, 0, 0], scale: [1, 1.6, 1], color: '#a78bfa' },
      { id: 'obstacle_1', name: 'Barrier A', shape: 'box', role: 'obstacle',
        position: [-1, 0.75, 0], rotation: [0, 0, 0], scale: [1.7, 1.5, 1.2], color: '#fb7185' },
      { id: 'obstacle_2', name: 'Barrier B', shape: 'box', role: 'obstacle',
        position: [2, 0.75, -2], rotation: [0, 25, 0], scale: [2, 1.5, 1], color: '#fb7185' },
      { id: 'prop_1', name: 'Tower', shape: 'cylinder', role: 'decoration',
        position: [-3, 1.5, -5], rotation: [0, 0, 0], scale: [2, 3, 2], color: '#34d399' },
      { id: 'prop_2', name: 'Crystal', shape: 'sphere', role: 'decoration',
        position: [3, 2, 4], rotation: [0, 0, 0], scale: [1.5, 1.5, 1.5], color: '#fbbf24' },
    ],
  };
}
