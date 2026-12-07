// ===== sw.js: il service worker =====
// È uno script che il browser tiene "di fianco" all'app, anche quando la pagina è chiusa.
// Si mette in mezzo tra l'app e internet: quando l'app chiede un file,
// il service worker può darle la copia salvata (cache) invece di scaricarla.
// Così l'app si apre anche senza connessione.

// Nome della cache. IMPORTANTE: quando modifichi i file dell'app,
// cambia il numero (v1 -> v2) così il telefono scarica le versioni nuove.
const CACHE = "armadio-v29";

// Cache a parte per i file dell'IA (Fase 8) presi da internet: la libreria Transformers.js
// e il suo motore WebAssembly. Non ha numero di versione: non va cancellata a ogni aggiornamento.
// (Il modello MobileCLIP lo salva da sola Transformers.js, nella cache "transformers-cache".)
const CACHE_IA = "armadio-ia";

// Elenco dei file da salvare per l'uso offline (come una lista Python)
const FILE_APP = [
  "./",
  "index.html",
  "style.css",
  "db.js",
  "colore.js",
  "ritaglio.js",
  "stile.js",
  "gusti.js",
  "generatore.js",
  "manichino.js",
  "frasi.js",
  "cnn.js",
  "tipo.js",
  "clip-testi.json",
  "modelli/cnn-tipo.onnx",
  "modelli/cnn-tipo.json",
  "modelli/frasi.json",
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

// Evento "activate": cancello le cache vecchie (es. armadio-v1 quando c'è armadio-v2).
// Solo quelle che iniziano con "armadio-v": le cache dell'IA restano (sono circa 50 MB da riscaricare!)
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((nomi) =>
      Promise.all(
        // filter e map funzionano come in Python:
        // [caches.delete(n) for n in nomi if n.startswith("armadio-v") and n != CACHE]
        nomi.filter((n) => n.startsWith("armadio-v") && n !== CACHE).map((n) => caches.delete(n))
      )
    )
  );
  self.clients.claim(); // prende subito il controllo delle pagine aperte
});

// Evento "fetch": succede ogni volta che l'app chiede un file.
// Strategia "prima la cache": se il file è salvato lo uso, altrimenti lo scarico.
// I file della libreria IA (da cdn.jsdelivr.net), la prima volta che li scarico, li salvo in CACHE_IA.
self.addEventListener("fetch", (evento) => {
  evento.respondWith(
    caches.match(evento.request).then((salvato) => {
      if (salvato) return salvato; // c'è la copia salvata: uso quella
      return fetch(evento.request).then((risposta) => {
        const daSalvare = evento.request.url.startsWith("https://cdn.jsdelivr.net/") && risposta.ok;
        if (daSalvare) {
          const copia = risposta.clone(); // una risposta si può leggere una volta sola: ne faccio una copia
          caches.open(CACHE_IA).then((cache) => cache.put(evento.request, copia));
        }
        return risposta;
      });
    })
  );
});
