import { parseScene3D, type Scene3D } from './model';

/** Pinned runtime for both sandboxed editing and static exported games. */
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';

/** Self-contained function stringified into HTML; avoid closure references. */
function startThreeScene(level: Scene3D, editable: boolean, THREE: any) {
  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
  const hint = document.getElementById('hint') as HTMLElement;
  const status = document.getElementById('status') as HTMLElement;
  const unavailable = document.getElementById('unavailable') as HTMLElement;
  unavailable.hidden = true;
  const world = new THREE.Scene();
  world.background = new THREE.Color(0x0b1222);
  world.fog = new THREE.Fog(0x0b1222, 25, 55);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  world.add(new THREE.HemisphereLight(0x9fb9ff, 0x203451, 2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(9, 16, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -22;
  sun.shadow.camera.right = sun.shadow.camera.top = 22;
  world.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 110),
    new THREE.MeshStandardMaterial({ color: 0x18263a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  world.add(ground);
  const grid = new THREE.GridHelper(100, 100, 0x365170, 0x22334e);
  grid.position.y = 0.008;
  world.add(grid);
  const actors = new THREE.Group();
  world.add(actors);
  const player = new THREE.Mesh(new THREE.SphereGeometry(0.37, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8 }));
  player.castShadow = true;
  world.add(player);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const intersection = new THREE.Vector3();
  let sceneData = level;
  let editMode = editable;
  let selected: string | null = null;
  let azimuth = 0.75;
  let elevation = 0.95;
  let distance = 24;
  let action: 'drag' | 'orbit' | null = null;
  let previous = { x: 0, y: 0 };
  let draggedId: string | null = null;
  let won = false;
  const pressed = new Set<string>();

  function setCamera() {
    const radius = Math.cos(elevation) * distance;
    camera.position.set(Math.sin(azimuth) * radius, Math.sin(elevation) * distance,
      Math.cos(azimuth) * radius);
    camera.lookAt(0, 0, 0);
  }
  function highlight() {
    actors.children.forEach((mesh: any) => {
      const active = mesh.userData.objectId === selected;
      mesh.material.emissive.setHex(active ? 0x455a86 : 0x000000);
      mesh.material.emissiveIntensity = active ? 0.6 : 0;
    });
  }
  function rebuild() {
    for (const old of [...actors.children]) {
      actors.remove(old);
      (old as any).geometry?.dispose();
      (old as any).material?.dispose();
    }
    for (const obj of sceneData.objects) {
      const geometry = obj.shape === 'sphere' ? new THREE.SphereGeometry(0.5, 24, 16)
        : obj.shape === 'cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24)
          : new THREE.BoxGeometry(1, 1, 1);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: obj.color, roughness: 0.7, metalness: obj.role === 'goal' ? 0.3 : 0.05,
      }));
      mesh.position.set(...obj.position);
      mesh.rotation.set(...obj.rotation.map(n => n * Math.PI / 180));
      mesh.scale.set(...obj.scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.objectId = obj.id;
      actors.add(mesh);
    }
    highlight();
    const spawn = sceneData.objects.find(obj => obj.role === 'spawn');
    player.position.set(spawn?.position[0] ?? 0, 0.37, spawn?.position[2] ?? 0);
    player.visible = !editMode;
    grid.visible = editMode;
    won = false;
    status.textContent = editMode ? 'EDIT MODE' : 'Reach the purple goal';
    hint.textContent = editMode
      ? 'Left click: select / drag · Right drag: orbit · Scroll: zoom'
      : 'WASD / Arrow keys: move · R: restart · Reach the goal';
  }
  function resize() {
    renderer.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), false);
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
  }
  function floorRay(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - rect.left) / rect.width * 2 - 1;
    pointer.y = -(event.clientY - rect.top) / rect.height * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectPlane(floorPlane, intersection) !== null;
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (!editMode) return;
    previous = { x: event.clientX, y: event.clientY };
    if (event.button === 0) {
      floorRay(event);
      const hit = raycaster.intersectObjects(actors.children, false)[0];
      selected = hit?.object.userData.objectId ?? null;
      window.parent.postMessage({ type: 'scene3d:selection', id: selected }, '*');
      highlight();
      if (selected) {
        action = 'drag';
        draggedId = selected;
      } else action = 'orbit';
    } else action = 'orbit';
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!action || !editMode) return;
    if (action === 'drag' && draggedId && floorRay(event)) {
      const mesh = actors.children.find((obj: any) => obj.userData.objectId === draggedId);
      if (mesh) {
        mesh.position.x = Math.max(-50, Math.min(50, Math.round(intersection.x * 2) / 2));
        mesh.position.z = Math.max(-50, Math.min(50, Math.round(intersection.z * 2) / 2));
      }
    } else {
      azimuth -= (event.clientX - previous.x) * 0.008;
      elevation = Math.max(0.18, Math.min(1.48, elevation + (event.clientY - previous.y) * 0.008));
      setCamera();
    }
    previous = { x: event.clientX, y: event.clientY };
  });
  const pointerEnd = () => {
    if (action === 'drag' && draggedId) {
      const mesh = actors.children.find((obj: any) => obj.userData.objectId === draggedId);
      if (mesh) window.parent.postMessage({
        type: 'scene3d:moved', id: draggedId, x: mesh.position.x, z: mesh.position.z,
      }, '*');
    }
    action = null;
    draggedId = null;
  };
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', pointerEnd);
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    distance = Math.max(6, Math.min(44, distance + event.deltaY * 0.025));
    setCamera();
  }, { passive: false });
  window.addEventListener('keydown', event => {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) event.preventDefault();
    pressed.add(event.key.toLowerCase());
    if (!editMode && event.key.toLowerCase() === 'r') rebuild();
  });
  window.addEventListener('keyup', event => pressed.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => pressed.clear());
  window.addEventListener('message', event => {
    if (event.source !== window.parent || !event.data) return;
    const incoming = event.data;
    if (incoming.type === 'scene3d:select') {
      selected = typeof incoming.id === 'string' ? incoming.id : null;
      highlight();
    } else if (incoming.type === 'scene3d:update') {
      if (incoming.scene && Array.isArray(incoming.scene.objects)) sceneData = incoming.scene;
      editMode = incoming.editMode === true;
      action = null;
      draggedId = null;
      pressed.clear();
      rebuild();
    }
  });
  let last = performance.now();
  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!editMode && !won) {
      let dx = 0;
      let dz = 0;
      if (pressed.has('w') || pressed.has('arrowup')) dz -= 1;
      if (pressed.has('s') || pressed.has('arrowdown')) dz += 1;
      if (pressed.has('a') || pressed.has('arrowleft')) dx -= 1;
      if (pressed.has('d') || pressed.has('arrowright')) dx += 1;
      if (dx || dz) {
        const length = Math.hypot(dx, dz);
        const nx = Math.max(-49, Math.min(49, player.position.x + dx / length * 5 * dt));
        const nz = Math.max(-49, Math.min(49, player.position.z + dz / length * 5 * dt));
        const blocked = sceneData.objects.some(obj => obj.role === 'obstacle' &&
          Math.abs(nx - obj.position[0]) < obj.scale[0] / 2 + 0.33 &&
          Math.abs(nz - obj.position[2]) < obj.scale[2] / 2 + 0.33 &&
          obj.position[1] - obj.scale[1] / 2 < 0.75);
        if (!blocked) { player.position.x = nx; player.position.z = nz; }
      }
      const goal = sceneData.objects.find(obj => obj.role === 'goal');
      if (goal && Math.hypot(player.position.x - goal.position[0],
        player.position.z - goal.position[2]) < Math.max(goal.scale[0], goal.scale[2]) / 2 + 0.35) {
        won = true;
        status.textContent = 'LEVEL COMPLETE! Press R to replay';
      }
    }
    renderer.render(world, camera);
    requestAnimationFrame(tick);
  }
  rebuild();
  setCamera();
  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(tick);
  window.parent.postMessage({ type: 'scene3d:ready' }, '*');
}

/** Exported HTML uses the same module and gameplay as the design iframe. */
export function compileScene3D(raw: unknown, editable = false, runtimeUrl = THREE_URL): string {
  const scene = parseScene3D(raw);
  const serialized = JSON.stringify(scene)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Three.js Game Level</title>',
    '<style>',
    '*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b1222;color:#e2e8f0;font:13px system-ui,sans-serif}',
    'canvas{display:block;width:100vw;height:100vh;touch-action:none}',
    '#hud{position:fixed;inset:12px auto auto 12px;max-width:calc(100vw - 24px);pointer-events:none;z-index:2}',
    '#status{display:inline-block;padding:8px 12px;border:1px solid #3b506d;background:#101c31dd;color:#7dd3fc;border-radius:8px;font-weight:700}',
    '#hint{margin-top:8px;padding:7px 10px;border-radius:7px;background:#101c31bb;color:#cbd5e1;line-height:1.5}',
    '#unavailable{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:32px;text-align:center;background:#0b1222;z-index:3}',
    '#unavailable[hidden]{display:none}',
    '</style></head><body>',
    '<canvas id="gameCanvas" tabindex="0" aria-label="Three.js 3D game"></canvas>',
    '<div id="hud"><div id="status">LOADING 3D SCENE</div><div id="hint">Loading Three.js…</div></div>',
    '<div id="unavailable">Unable to load Three.js. Check your network connection and WebGL support.</div>',
    '<script type="module">',
    'import * as THREE from "' + runtimeUrl + '";',
    '(' + startThreeScene.toString() + ')(' + serialized + ', ' + (editable ? 'true' : 'false') + ', THREE);',
    '</script></body></html>',
  ].join('\n');
}
