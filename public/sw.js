/*
 * The Circles service worker.
 *
 * It caches nothing. Every member page is private and changes by the minute, so a cache
 * could only serve someone stale or someone else's data on a shared device. Its jobs are:
 *   - a calm offline screen when a navigation fails (built here, so it needs no cache);
 *   - showing Web Push notifications, whose text the server already made general;
 *   - opening the right page when a notification is tapped, on this origin only.
 */
const VERSION = "circles-sw-3";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  // Remove any cache an earlier version might have made: none should exist.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const offline = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000"><title>Offline · Circles</title>
<style>
  html,body{margin:0;height:100%;background:#000;color:#fff;font:17px/1.45 system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
  main{min-height:100dvh;display:grid;place-items:center;padding:24px;padding-bottom:calc(24px + env(safe-area-inset-bottom));text-align:center;box-sizing:border-box}
  h1{font:400 30px/1.15 ui-serif,'New York',Georgia,serif;letter-spacing:-.02em;margin:22px 0 8px}
  p{color:rgb(235 235 245 / .6);margin:0 0 26px;max-width:22em}
  button{font:inherit;font-weight:600;color:#fff;background:#2f5bc9;border:0;border-radius:999px;padding:13px 26px;min-height:48px;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
  button:active{opacity:.8}
</style></head><body><main><div>
<svg width="56" height="56" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="33" stroke="#fff" fill="none" stroke-width="10" stroke-dasharray="187.763 208" transform="rotate(-28 50 50)"/><circle cx="73.335" cy="26.665" r="6.2" fill="#7AA2FF"/></svg>
<h1>You're offline.</h1><p>Circles keeps nothing on this device, so it needs a connection to show your network.</p>
<button onclick="location.reload()">Try again</button></div></main></body></html>`;

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(offline, {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        }),
    ),
  );
});

/** Only a page of the member app may be opened from a notification. */
function safePath(value) {
  return typeof value === "string" && /^\/app\/[a-z0-9/_@.-]*$/i.test(value) && !value.includes("..") ? value : "/app/notifications";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title.slice(0, 60) : "Circles";
  const body = typeof data.body === "string" ? data.body.slice(0, 160) : "Something new on Circles";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/app-icon-192.png",
      badge: "/app-icon-badge.png",
      tag: safePath(data.url),
      data: { url: safePath(data.url) },
    }),
  );
});

/*
 * An open Circles window moves to the page in place, keeping its state and scroll position;
 * one that does not answer within a moment (an older page, or one still loading) is navigated.
 */
function ask(client, url) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 800);
    channel.port1.onmessage = () => { clearTimeout(timer); resolve(true); };
    client.postMessage({ type: "circles:open", url }, [channel.port2]);
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.url);
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        const open = new URL(client.url);
        if (open.origin !== self.location.origin || !open.pathname.startsWith("/app/")) continue;
        await client.focus();
        if (await ask(client, path)) return;
        if ("navigate" in client) return client.navigate(target);
      }
      return self.clients.openWindow(target);
    }),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "version" && event.source) event.source.postMessage(VERSION);
});
