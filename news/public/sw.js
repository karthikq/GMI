/* Good Morning Indian — push service worker.
   Deliberately tiny: it only handles push lifecycle. No fetch handler means
   no caching, so articles and authenticated APIs always stay fresh.
   Payload shape (kept < ~3.5KB for Web Push limits):
   { n, c, t, title, body, icon, badge, image, url, p, ts, tag, exp } */

const SITE_ORIGIN = self.location.origin;
const FALLBACK_ICON = "/icon-192.png";
const FALLBACK_BADGE = "/badge-96.png";

function report(event, payload, endpoint) {
  // Best-effort telemetry — a "received" only proves the push reached the
  // service worker, not that a human saw the notification.
  const body = {
    event,
    notificationId: payload && payload.n,
    campaignId: payload && payload.c,
    endpoint,
  };
  return fetch("/api/push/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => {});
}

function destinationUrl(payload) {
  // Only ever navigate inside this origin — payload URLs are validated
  // server-side too, but the worker re-checks before opening anything.
  try {
    const url = new URL(payload.url || "/", SITE_ORIGIN);
    return url.origin === SITE_ORIGIN ? url.href : "/";
  } catch (e) {
    return "/";
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload;
  try {
    payload = event.data.json();
  } catch (e) {
    payload = { title: "Good Morning Indian", body: event.data.text() };
  }

  event.waitUntil((async () => {
    // Expired payload — don't disturb the reader with stale news.
    if (payload.exp && payload.exp * 1000 < Date.now()) return;

    const subscription = await self.registration.pushManager.getSubscription();
    await report("received", payload, subscription && subscription.endpoint);

    const options = {
      body: String(payload.body || "").slice(0, 320),
      icon: payload.icon || FALLBACK_ICON,
      badge: payload.badge || FALLBACK_BADGE,
      tag: payload.tag || (payload.n ? "gmi-" + payload.n : undefined),
      // Alert the user audibly/haptically: renotify re-triggers the alert on
      // same-tag updates, vibrate gives Android a pattern. Actual sound is
      // governed by the OS notification channel, not the web payload.
      renotify: payload.p === "URGENT" || payload.p === "HIGH",
      silent: false,
      vibrate:
        payload.p === "URGENT" ? [300, 100, 300, 100, 300]
          : payload.p === "HIGH" ? [200, 100, 200]
            : [100],
      requireInteraction: payload.p === "URGENT",
      timestamp: typeof payload.ts === "number" ? payload.ts : Date.now(),
      data: {
        url: destinationUrl(payload),
        n: payload.n,
        c: payload.c,
        t: payload.t,
        endpoint: subscription && subscription.endpoint,
      },
    };
    // Images only where supported — unsupported keys are ignored by
    // spec-compliant browsers, but Safari throws on unknown options.
    if (payload.image) {
      try {
        if (!("Notification" in self) || "image" in Notification.prototype) {
          options.image = payload.image;
        }
      } catch (e) {
        try { options.image = payload.image; } catch (_) {}
      }
    }
    await self.registration.showNotification(
      String(payload.title || "Good Morning Indian").slice(0, 120),
      options,
    );
  })());
});

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};
  event.notification.close();
  event.waitUntil((async () => {
    await report("clicked", { n: data.n, c: data.c }, data.endpoint);
    const url = data.url || "/";
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // Focus an existing site tab and navigate it rather than piling up tabs.
    for (const client of all) {
      if (client.url.startsWith(SITE_ORIGIN) && "focus" in client) {
        await client.focus();
        if ("navigate" in client) return client.navigate(url);
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

self.addEventListener("notificationclose", (event) => {
  const data = event.notification.data || {};
  event.waitUntil(report("closed", { n: data.n, c: data.c }, data.endpoint));
});
