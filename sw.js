/* Bali-Lotus admin service worker: Web Push only.
   No caching: admin data must always be live. */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  var title = data.title || "🪷 Nouvelle réservation en attente";
  var options = {
    body: data.body || "",
    icon: "/assets/apple-touch-icon.png",
    badge: "/assets/apple-touch-icon.png",
    tag: data.tag || "bali-lotus-reservation",
    renotify: true,
    data: { url: data.url || "/admin" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || "/admin";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        var url = new URL(clients[i].url);
        if (url.pathname === "/admin" || url.pathname === "/admin.html" || url.pathname === "/admin/") {
          if ("focus" in clients[i]) return clients[i].focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
