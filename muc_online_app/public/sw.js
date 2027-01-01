const CACHE_NAME = "airline-operations-center-shell-v124";
const APP_SHELL = [
  "/",
  "/login",
  "/dashboard",
  "/config.js",
  "/app.js?v=maintenance-sizing-management-v3-20270101",
  "/maintenance-management-dashboard-ui.mjs?v=20270101-admin-attribution-v31",
  "/maintenance-allocation-categories.mjs?v=20261222-category-closure-p3",
  "/maintenance-workspace.css?v=maintenance-sizing-v1",
  "/maintenance-workspace-ui.mjs?v=20261204-workspace-r3",
  "/nonroutine-review-workbench.mjs?v=20261222-category-display",
  "/nonroutine-library.mjs?v=equal-main-v1",
  "/maintenance-standard-finalization-view.mjs?v=20261222-category-display",
  "/nonroutine-finalization-view.mjs?v=20261222-category-display",
  "/maintenance-standard-import-workbench.mjs?v=equal-main-v1",
  "/nonroutine-notification-view.mjs?v=20261204-workspace-r3",
  "/nonroutine-correction-workbench.mjs?v=20261231-settlement-status",
  "/performance-ledger.mjs?v=20261221-subpages",
  "/maintenance-period-workbench.mjs?v=20261204-workspace-r3",
  "/maintenance-cross-period-workbench.mjs?v=20261204-workspace-r3",
  "/maintenance-standard-management-workbench.mjs?v=equal-main-v1",
  "/maintenance-approved-standard-workbench.mjs?v=equal-main-v1",
  "/maintenance-standard-picker.mjs?v=equal-main-v1",
  "/attendance.mjs?v=2",
  "/attendance-view.mjs",
  "/attendance-offset-ui.mjs",
  "/action-task-realtime.mjs",
  "/attendance-presentation.mjs",
  "/attendance-leave-view.mjs",
  "/attendance-approval-plan-view.mjs",
  "/attendance-leave-model.mjs",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png"
];

function isBusinessRequest(url) {
  return url.pathname.startsWith("/api/");
}

function isSameOrigin(requestUrl) {
  return requestUrl.origin === self.location.origin;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      return cache.match("/dashboard") || cache.match("/");
    }
    throw error;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (!isSameOrigin(url) || isBusinessRequest(url)) return;
  if (!["GET", "HEAD"].includes(event.request.method)) return;
  event.respondWith(networkFirst(event.request));
});
