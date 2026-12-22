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