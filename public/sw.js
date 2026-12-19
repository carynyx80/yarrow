// Yarrow service worker: shows Safe guardian push alerts and opens the one-tap cancel page on click.
// Push only. It does not cache or intercept page requests.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  const title = d.title || "Yarrow Safe alert";
  const actions = d.hasCancel ? [{ action: "cancel", title: "Cancel withdrawal" }, { action: "emergency", title: "Freeze & sweep" }] : [];
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    icon: "/brand/icon-512.png",
    badge: "/brand/favicon.svg",
    tag: d.url || title,
    renotify: true,
    requireInteraction: !!d.urgent,
    data: { url: d.url || "/", emergencyUrl: d.emergencyUrl || null },
    actions,
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  let url = e.action === "emergency" && data.emergencyUrl ? data.emergencyUrl : data.url || "/";
  try { const u = new URL(url, self.location.origin); if (u.protocol !== "https:" && u.origin !== self.location.origin) url = "/"; else url = u.href; } catch { url = "/"; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) if (w.url === url && "focus" in w) return w.focus();
    return self.clients.openWindow(url);
  })());
});
