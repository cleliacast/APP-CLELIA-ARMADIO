// ===== app.js: la logica dell'app =====
// Per ora fa solo due cose:
// 1. registra il service worker (il file che fa funzionare l'app offline)
// 2. scrive un messaggio di stato sulla pagina

// document.getElementById cerca nella pagina l'elemento con id="stato".
// In Python sarebbe come: stato = pagina.trova(id="stato")
// "const" = variabile che non verrà riassegnata (in Python non c'è, è una convenzione)
const stato = document.getElementById("stato");

// Controllo se il browser supporta i service worker.
// Python:  if "serviceWorker" in navigator:
if ("serviceWorker" in navigator) {
  // register() restituisce una "Promise": un risultato che arriverà più tardi.
  // .then(...) = "quando è pronto, fai questo"; .catch(...) = "se va male, fai questo".
  // In Python sarebbe simile a:
  //   try:
  //       registrazione = await navigator.serviceWorker.register("sw.js")
  //       stato.testo = "..."
  //   except Exception as errore:
  //       ...
  navigator.serviceWorker
    .register("sw.js")
    .then(() => {
      // "() => { ... }" è una funzione senza nome, come lambda in Python
      // (ma può contenere più righe)
      stato.textContent = "App pronta ✓ (funziona anche offline)";
    })
    .catch((errore) => {
      stato.textContent = "Service worker non attivo";
      console.error(errore); // console.error = print() sugli errori, si vede negli strumenti sviluppatore
    });
} else {
  stato.textContent = "Il browser non supporta l'uso offline";
}
