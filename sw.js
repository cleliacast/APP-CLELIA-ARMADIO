// ===== sw.js: il service worker =====
// È uno script che il browser tiene "di fianco" all'app, anche quando la pagina è chiusa.
// Si mette in mezzo tra l'app e internet: quando l'app chiede un file,
// il service worker può darle la copia salvata (cache) invece di scaricarla.
// Così l'app si apre anche senza connessione.

// Nome della cache. IMPORTANTE: quando modifichi i file dell'app,
// cambia il numero (v1 -> v2) così il telefono scarica le versioni nuove.
const CACHE = "armadio-v19";

// Elenco dei file da salvare per l'uso offline (come una lista Python)
const FILE_APP = [
  "./",
  "index.html",
  "style.css",
  "db.js",
  "colore.js",
  "stile.js",
  "generatore.js",
  "manichino.js",
  "app.js",
  "manifest.json",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

// Evento "install": succede la prima volta che il service worker viene installato.
// addEventListener("install", funzione) = "quando succede 'install', chiama questa funzione".
// In Python è come registrare una callback: on("install", funzione)
self.addEventListener("install", (evento) => {
  // waitUntil: "non considerare finita l'installazione finché non ho salvato tutti i file"
  evento.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILE_APP))
  );
  self.skipWaiting(); // attiva subito la nuova versione
});

// Evento "activate": cancello le cache vecchie (es. armadio-v1 quando c'è armadio-v2)
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((nomi) =>
      Promise.all(
        // filter e map funzionano come in Python:
        // [caches.delete(n) for n in nomi if n != CACHE]
        nomi.filter((n) => n !== CACHE).map((n) => caches.delete(n))
      )
    )
  );
  self.clients.claim(); // prende subito il controllo delle pagine aperte
});

// Evento "fetch": succede ogni volta che l'app chiede un file.
// Strategia "prima la cache": se il file è salvato lo uso, altrimenti lo scarico.
self.addEventListener("fetch", (evento) => {
  evento.respondWith(
    caches.match(evento.request).then((salvato) => salvato || fetch(evento.request))
    // "a || b" in JavaScript = "a or b" in Python: se a è vuoto, usa b
  );
});
