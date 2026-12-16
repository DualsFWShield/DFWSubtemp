const CACHE_NAME = 'dfwsubtemp-v14';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './icon.svg',
  './icon-monochrome.svg',
  './data/game-data.json',
  './src/dfws-bridge.js',
  './src/storage.js',
  './src/audio.js',
  './src/haptics.js',
  './src/math3d.js',
  './src/meshes.js',
  './src/glb-loader.js',
  './src/textures.js',
  './src/renderer3d.js',
  './src/track-generator.js',
  './src/game-engine.js',
  './src/ui.js',
  './src/main.js',
  './assets/textures/sandstone_diff.jpg',
  './assets/textures/sandstone_nor.jpg',
  './assets/textures/castle_brick_diff.jpg',
  './assets/textures/castle_brick_nor.jpg',
  './assets/textures/gravel_diff.jpg',
  './assets/textures/gravel_nor.jpg',
  './assets/textures/metal_plate_diff.jpg',
  './assets/textures/metal_plate_nor.jpg',
  './assets/textures/corrugated_iron_diff.jpg',
  './assets/textures/corrugated_iron_nor.jpg',
  './assets/models/train-subway-a.glb',
  './assets/models/train-subway-b.glb',
  './assets/models/train-bullet-a.glb',
  './assets/models/train-bullet-b.glb',
  './assets/models/construction-barrier.glb',
  './assets/models/column-large.glb',
  './assets/models/fire-basket.glb',
  './assets/models/palm-detailed-bend.glb',
  './assets/models/coin-gold.glb',
  './assets/models/jewel.glb',
  './assets/models/skateboard.glb',
  './assets/models/wall-pillar.glb',
  './assets/models/train-colormap.png',
  './assets/models/city-roads-colormap.png',
  './assets/models/graveyard-colormap.png',
  './assets/models/pirate-colormap.png',
  './assets/models/platformer-colormap.png',
  './assets/models/mini-skate-colormap.png',
  './assets/models/space-station-colormap.png'
];

const OPTIONAL_EXTERNAL_ASSETS = [
  'https://ui.dualsfwshield.be/DFWS-Core/js/dfws-bootstrap.js',
  'https://ui.dualsfwshield.be/DFWS-Core/css/dfws-core.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/dfws-tokens.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/dfws-components.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/themes/presets.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/themes/style-standard.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/themes/style-liquid-glass.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/themes/style-nothing.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/themes/style-flat.css',
  'https://ui.dualsfwshield.be/DFWS-Core/css/themes/style-neon.css',
  'https://ui.dualsfwshield.be/DFWS-Core/js/dfws-engine.js',
  'https://ui.dualsfwshield.be/DFWS-Core/js/dfws-shell.js',
  'https://ui.dualsfwshield.be/DFWS-Core/apps-registry.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(CORE_ASSETS);
        for (const url of OPTIONAL_EXTERNAL_ASSETS) {
          try {
            await cache.add(url);
          } catch {
            // Non-blocking when offline
          }
        }
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
