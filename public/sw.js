self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : "Familien-Haushalt";

  const tag =
    typeof payload.tag === "string" && payload.tag.trim()
      ? payload.tag.trim()
      : `household-${Date.now()}`;

  const options = {
    body:
      typeof payload.body === "string" && payload.body.trim()
        ? payload.body.trim()
        : "Neue Aktivität vorhanden.",
    icon:
      typeof payload.icon === "string" && payload.icon.trim()
        ? payload.icon.trim()
        : "/icon-192.png",
    badge:
      typeof payload.badge === "string" && payload.badge.trim()
        ? payload.badge.trim()
        : "/icon-192.png",
    tag,
    renotify: payload.renotify !== undefined ? Boolean(payload.renotify) : true,
    data: {
      url:
        typeof payload.url === "string" && payload.url.trim()
          ? payload.url.trim()
          : payload?.data?.url || "/",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      for (const client of list) {
        if ("focus" in client) {
          try {
            if ("navigate" in client && client.url !== targetUrl) {
              await client.navigate(targetUrl);
            }
          } catch {
            // Fallback auf Fokus
          }
          return client.focus();
        }
      }
      return clients.openWindow(targetUrl);
    })
  );
});