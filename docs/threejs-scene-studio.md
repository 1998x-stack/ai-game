# Three.js 3D Scene Studio

## Scope

AI Game Studio now includes a **Three.js 3D** tab alongside the original 2D design canvas and Agent-generated Game Preview. The 3D scene editor is intentionally file-native and independent from generated \`scripts/game.js\`: it does not overwrite existing game source or silently trigger a build.

## Designer workflow

1. Open the Next.js studio with \`npm run dev\` and create/open a session.
2. Select **Three.js 3D**. A starter world shows a player spawn, goal, obstacles and props.
3. Choose a role (decoration, obstacle, spawn, goal) and primitive (box, sphere, cylinder); click **+** to place it.
4. Select a mesh in the viewport or object list. Drag meshes on the ground X/Z plane, or edit position / rotation / scale / color numerically. Use right-drag to orbit and mouse wheel to zoom.
5. **Playtest** runs a bounded WASD / arrow-key navigation prototype with obstacle blocking and goal completion. Press **R** to reset. **Back to Edit** restores editing.
6. **Save** writes \`scene3d.json\` in the session workspace with an optimistic revision. Concurrent stale edits receive HTTP 409 rather than silently overwriting another editor.
7. **Build & Preview** explicitly saves, generates \`output/index.html\`, and opens it in the existing sandboxed Game Preview tab.
8. **HTML** downloads a standalone game entrypoint. The existing **Publish** action can publish the built \`index.html\` as a GitHub Pages site after configuring a personal GitHub token.

The main repository's GitHub Pages workflow publishes only the landing page in \`assets/\`. The **studio** itself needs a Next.js server; it cannot be hosted as this repository's static landing page. Exported **games** can be deployed statically.

## Runtime and data boundaries

- Schema v1: 80 objects maximum; fixed primitive/role enums; bounded finite 3D transforms; safe names/IDs/colors; no arbitrary scripts, HTML or external asset URLs.
- Scene JSON is stored under a validated workspace root. Writers reject symlinks, use an exclusive lock and write with an atomic rename and a SHA-256 compare-and-swap revision.
- The editor viewport uses \`sandbox="allow-scripts"\` **without** \`allow-same-origin\`. Parent messages are accepted only from that iframe's \`contentWindow\`; child messages are accepted only from the parent.
- The compiler converts scene data to inert escaped JSON, never executable text. The exported game imports pinned **Three.js 0.180.0** from jsDelivr at runtime. **Internet access to this CDN and WebGL are required.** A later offline packaging pass should vendor the runtime and attach integrity metadata.
- Game movement uses a simple X/Z arcade controller and axis-aligned collision approximation; it is **not** a full physics engine. Rotated obstacle collision is approximate.
- Building overwrites the current session \`output/index.html\` preview, but does **not** overwrite \`scripts/game.js\`. Generated source remains independently buildable.
- Publishing creates an isolated temporary Git repository with only **\`index.html\`**, not a public copy of private workspace source, session metadata, or assets. The temporary directory is removed on completion.

## Verification

Run \`npm run typecheck && npm run lint && npm test && npm run build\`. The CI browser workflow continues to exercise the original Design Canvas. 3D tests cover schema rejection, HTML escaping, concurrency, symlink protection, same-origin/capability enforcement and build output. Real WebGL visual inspection requires an online Chromium/WebGL environment.

## Next stages

- Offline vendored Three.js runtime and static artifact integrity
- Optional GLTF/GLB import through the existing licensed asset catalog
- Grid-snapping options, gizmos, multi-selection, undo/redo
- Physics/collision plugins and versioned behavior graphs
- End-to-end production deployment and browser GPU acceptance evidence
