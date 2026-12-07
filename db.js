// ===== db.js: il "database" dell'app, salvato sul telefono =====
// Usiamo IndexedDB, un piccolo database che ogni browser ha al suo interno.
// Ogni capo è un "oggetto" (come un dizionario Python) salvato nello "store" chiamato "capi".
// Lo store è come una tabella: ogni capo ha un "id" numerico che IndexedDB assegna da solo.
//
// IndexedDB è vecchio e scomodo: invece di restituire i risultati, chiama delle funzioni
// "onsuccess" / "onerror". Qui lo "avvolgiamo" in Promise, così nel resto dell'app
// possiamo scrivere semplicemente:   const capi = await tuttiICapi();
// (await funziona come in Python con asyncio: "aspetta il risultato e poi continua")

const DB_NOME = "armadio";
const DB_VERSIONE = 1; // se un giorno cambio la struttura del database, aumento questo numero
let dbAperto = null;   // tengo il database aperto per non riaprirlo ogni volta

// Apre (o crea, la prima volta) il database.
function apriDB() {
  if (dbAperto) return Promise.resolve(dbAperto); // già aperto: lo restituisco subito

  // new Promise((resolve, reject) => ...) crea un "risultato futuro":
  // resolve(x) = "ecco il risultato x", reject(e) = "è andata male con l'errore e"
  return new Promise((resolve, reject) => {
    const richiesta = indexedDB.open(DB_NOME, DB_VERSIONE);

    // Succede solo la prima volta (o quando aumento DB_VERSIONE): creo lo store "capi"
    richiesta.onupgradeneeded = () => {
      const db = richiesta.result;
      if (!db.objectStoreNames.contains("capi")) {
        // keyPath "id" + autoIncrement: l'id lo assegna IndexedDB (1, 2, 3…)
        db.createObjectStore("capi", { keyPath: "id", autoIncrement: true });
      }
    };
    richiesta.onsuccess = () => {
      dbAperto = richiesta.result;
      resolve(dbAperto);
    };
    richiesta.onerror = () => reject(richiesta.error);
  });
}

// Trasforma una singola richiesta IndexedDB in una Promise (vedi spiegazione in alto)
function comePromise(richiesta) {
  return new Promise((resolve, reject) => {
    richiesta.onsuccess = () => resolve(richiesta.result);
    richiesta.onerror = () => reject(richiesta.error);
  });
}

// Apre lo store "capi" in lettura ("readonly") o scrittura ("readwrite")
async function storeCapi(modo) {
  const db = await apriDB();
  return db.transaction("capi", modo).objectStore("capi");
}

// ---- Le funzioni usate dall'app ----
// "async function" = come "async def" in Python: dentro si può usare await

// Restituisce la lista di tutti i capi
async function tuttiICapi() {
  const store = await storeCapi("readonly");
  return comePromise(store.getAll());
}

// Salva un capo: se ha già un id lo sovrascrive (modifica), altrimenti ne crea uno nuovo.
// Restituisce l'id del capo.
async function salvaCapo(capo) {
  const store = await storeCapi("readwrite");
  return comePromise(store.put(capo));
}

// Elimina il capo con quell'id
async function eliminaCapo(id) {
  const store = await storeCapi("readwrite");
  return comePromise(store.delete(id));
}

// Usata dall'importazione del backup: cancella tutto e mette i capi del backup.
// È fatto in un'unica "transazione": o riesce tutto, o non cambia niente.
async function sostituisciTuttiICapi(capi) {
  const db = await apriDB();
  return new Promise((resolve, reject) => {
    const transazione = db.transaction("capi", "readwrite");
    const store = transazione.objectStore("capi");
    store.clear();
    for (const capo of capi) store.put(capo); // for ... of = "for capo in capi" di Python
    transazione.oncomplete = () => resolve();
    transazione.onerror = () => reject(transazione.error);
  });
}
