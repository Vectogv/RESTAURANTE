/* Guarda la carta en el celular del cliente. Solo atiende las direcciones /m/… (el QR): caja y administración no pasan por aquí.
   Las partes y las fotos nunca cambian de contenido con el mismo nombre: si ya están guardadas no se vuelven a bajar. */
const PARTES = 'carta-partes-1', FOTOS = 'carta-fotos-1', BASE = 'carta-base-1';
const PAGINA = '/carta-guardada';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('carta-') && ![PARTES, FOTOS, BASE].includes(n)) await caches.delete(n);
  await self.clients.claim();
})()));

async function recortar(caja, maximo) {
  const claves = await caja.keys();
  for (const c of claves.slice(0, Math.max(0, claves.length - maximo))) await caja.delete(c);
}

async function guardado(e, nombre, maximo) {
  const caja = await caches.open(nombre);
  const previo = await caja.match(e.request.url);
  if (previo) return previo;
  const r = await fetch(e.request);
  if (r.status === 200) {
    const copia = r.clone();
    e.waitUntil(caja.put(e.request.url, copia).then(() => recortar(caja, maximo)).catch(() => {}));  // celular sin espacio: sigue sin guardar
  }
  return r;
}

/** La página siempre se busca primero en internet; si en 3 segundos no llega, se abre la guardada. */
async function pagina(e) {
  const previa = await (await caches.open(BASE)).match(PAGINA);
  const red = fetch(e.request);
  if (!previa) return red;
  red.catch(() => {});
  const espera = new Promise(listo => setTimeout(listo, 3000, null));
  const r = await Promise.race([red.catch(() => null), espera]);
  return r && r.status < 500 ? r : previa;
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') e.respondWith(pagina(e));
  else if (u.pathname.startsWith('/assets/')) e.respondWith(guardado(e, PARTES, 300));
  else if (u.pathname.startsWith('/api/foto/')) e.respondWith(guardado(e, FOTOS, 200));
});

/** Cuando la carta ya abrió: se guardan sus partes y, de último, la página. Así nunca queda una página sin sus partes. */
self.addEventListener('message', e => {
  if (e.data?.tipo !== 'guardar') return;
  e.waitUntil((async () => {
    const partes = await caches.open(PARTES);
    const traer = async url => await partes.match(url) || (await partes.add(url), partes.match(url));
    const usadas = new Set(e.data.partes);
    for (const url of usadas) await traer(url);
    const r = await fetch(e.data.pagina, { cache: 'no-store' });
    if (!r.ok) return;
    const html = await r.clone().text();
    const principales = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => new URL(m[1], location.origin).href);
    for (const url of principales) {
      const nueva = !await partes.match(url);
      const parte = await traer(url);
      usadas.add(url);
      if (!nueva || !url.endsWith('.js')) continue;
      // Se publicó otra versión: se bajan también sus partes de la carta, para que la próxima vez abra completa.
      for (const [, n] of (await parte.text()).matchAll(/"assets\/((?:Cliente|index)-[^"]+)"/g)) {
        usadas.add(`${location.origin}/assets/${n}`);
        await traer(`${location.origin}/assets/${n}`);
      }
    }
    await (await caches.open(BASE)).put(PAGINA, r);
    for (const c of await partes.keys()) if (!usadas.has(c.url)) await partes.delete(c);  // lo de versiones viejas
  })().catch(() => {}));
});
