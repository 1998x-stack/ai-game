# Downloadable Game Builds

## User flow

1. Create a 2D game with the Agent, or edit a level in **Three.js 3D**.
2. Run **Build** / **Build & Preview**. A successful build produces an immutable
   build ID and two downloadable files.
3. In **Game Preview**, select **HTML** or **ZIP**. The Three.js editor's **HTML**
   button also builds and downloads the current level, with conflict protection.
4. Optionally publish the same output through the existing GitHub Pages workflow.

## Artifacts and endpoints

- Current preview remains output/index.html.
- Build snapshots: output/builds/{buildId}/index.html, game.zip, manifest.json.
- Latest version: output/latest.json.
- GET /api/builds/:sessionId returns the latest manifest or null.
- GET /api/builds/:sessionId/:buildId/download?format=html|zip returns an
  authenticated attachment with no-store, nosniff, and CSP sandbox.

Only valid UUID session/build IDs are accepted. The API requires the existing
signed, session-scoped capability cookie. Build outputs are stored atomically,
checked for symlinks, and HTML is checked against the manifest SHA-256 before
download. A failed build cannot create a new successful download pointer.

game.zip contains the identical index.html, a build manifest.json,
and a short README.txt; Three.js ZIP files also include LICENSE-THREE.txt.

## Offline guarantees

Three.js exports embed the official pinned **Three.js r180** minified
three.core.min.js and three.module.min.js bundles as nested base64 data:
ES module URLs. The browser does **not** need a CDN or build server to load
the runtime. Source files and MIT license were imported from
mrdoob/three.js at tag r180 into vendor/. They must be shipped with the
studio server (not with the HTML/ZIP, where JS is already embedded).
The game requires a current browser with WebGL support.

2D exports already inline known scripts/ and assets/, but Agent-authored
code may still issue arbitrary network requests. Hence 2D manifests deliberately
do **not** assert offline compatibility. The studio does not currently support
offline packaging of dynamically fetched external assets or arbitrary JS imports.

## Verification

- npm run typecheck
- npm test
- npm run build
- npm run test:browser after npx playwright install chromium

Regression cases cover version isolation, the ZIP central directory, integrity
checks, session authorization, path/symlink rejection, Three.js nested
module embedding, and browser UI download links.

## Limitations

- This feature produces browser games, not platform-native EXE / APP files.
- ZIP output uses DEFLATE via the Node standard library; no bundler or npm
  dependency is added.
- Old builds are retained in the workspace. Automatic TTL/quota cleanup is a
  separate operational concern; configure workspace retention in deployments.
- Current GitHub Pages publisher still reads output/index.html, so it
  publishes the current build, not an arbitrarily selected historical build.
