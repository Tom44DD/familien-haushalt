self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = parsed;
      }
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

  const rawUrl =
    typeof payload.url === "string" && payload.url.trim()
      ? payload.url.trim()
      : typeof payload?.data?.url === "string" && payload.data.url.trim()
        ? payload.data.url.trim()
        : "/";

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
      url: rawUrl,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawTarget = event.notification?.data?.url || "/";
  const targetUrl = new URL(rawTarget, self.location.origin).toString();

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (list) => {
        const sameOriginClient = list.find((client) => {
          try {
            return (
              new URL(client.url).origin === self.location.origin &&
              "focus" in client
            );
          } catch {
            return false;
          }
        });

        if (sameOriginClient) {
          try {
            if (
              "navigate" in sameOriginClient &&
              sameOriginClient.url !== targetUrl
            ) {
              await sameOriginClient.navigate(targetUrl);
            }
          } catch {
            // Fallback auf Fokus
          }
          return sameOriginClient.focus();
        }

        return clients.openWindow(targetUrl);
      })
  );
});