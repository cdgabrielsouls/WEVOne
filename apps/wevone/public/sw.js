const manifestEntries = self.__WB_MANIFEST
void manifestEntries

self.addEventListener('push', (event) => {
  let payload = {
    title: 'WEVOne',
    body: 'You have a new community update.',
    url: '/portal',
    tag: undefined,
  }
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() }
    } catch {
      payload.body = event.data.text()
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/wevone-cat-mascot.png',
      badge: '/wevone-cat-mascot.png',
      tag: payload.tag,
      renotify: false,
      data: { url: payload.url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/portal', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin)) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      return self.clients.openWindow(targetUrl)
    }),
  )
})
