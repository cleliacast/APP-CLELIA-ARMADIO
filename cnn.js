// ===== cnn.js: Fase 8, la MIA CNN (addestrata in Python) che gira nel browser =====
//
// Il modello è modelli/cnn-tipo.onnx, creato da addestramento/addestra_cnn.py
// (MobileNetV3-Small + transfer learning su due dataset di foto di vestiti).
// ONNX è un formato "neutro" per le reti neurali: PyTorch lo scrive, onnxruntime lo esegue.
// Nel browser uso onnxruntime-web, la stessa versione che usa già Transformers.js (tipo.js),
// così il motore WebAssembly (27 MB) è lo stesso file e non si scarica due volte.

const URL_ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/ort.webgpu.min.mjs";

let promessaCnn = null;

// Carica onnxruntime, il modello e le sue informazioni (solo la prima volta)
function caricaCnn() {
  if (!promessaCnn) {
    promessaCnn = (async () => {
      const ort = await import(URL_ORT);
      const [sessione, info] = await Promise.all([
        // "wasm" = esegui sul processore con WebAssembly (funziona su tutti i telefoni)
        ort.InferenceSession.create("modelli/cnn-tipo.onnx", { executionProviders: ["wasm"] }),
        fetch("modelli/cnn-tipo.json").then((r) => r.json()), // {categorie: [...], lato: 128}
      ]);
      return { ort, sessione, info };
    })();
    promessaCnn.catch(() => (promessaCnn = null)); // se fallisce, si riproverà
  }
  return promessaCnn;
}

// Prepara la foto ESATTAMENTE come quadrata_su_bianco() in addestramento/comune.py:
// foto al centro di un quadrato bianco lato×lato, senza deformarla.
// Poi i pixel diventano un array di numeri 0..1 nell'ordine che vuole PyTorch:
// prima tutto il rosso, poi tutto il verde, poi tutto il blu (formato "CHW").
async function fotoPerCnn(foto, lato) {
  const bitmap = await createImageBitmap(foto);
  // 1. PRIMA lo sfondo bianco, a grandezza piena (le parti trasparenti diventano bianche)…
  const grande = document.createElement("canvas");
  grande.width = bitmap.width;
  grande.height = bitmap.height;
  const g = grande.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, grande.width, grande.height);
  g.drawImage(bitmap, 0, 0);
  // 2. …POI la rimpicciolisco al centro del quadrato lato×lato
  const scala = lato / Math.max(bitmap.width, bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scala));
  const h = Math.max(1, Math.round(bitmap.height * scala));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = lato;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, lato, lato);
  ctx.imageSmoothingQuality = "high"; // rimpicciolimento morbido, come PIL
  // Math.floor((lato - w) / 2) = (lato - w) // 2 di Python
  ctx.drawImage(grande, Math.floor((lato - w) / 2), Math.floor((lato - h) / 2), w, h);
  const pixel = ctx.getImageData(0, 0, lato, lato).data; // [r, g, b, a, r, g, b, a, …]

  // Float32Array = array di numeri decimali a 32 bit (come np.zeros(n, dtype=np.float32))
  const n = lato * lato;
  const dati = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    dati[i] = pixel[i * 4] / 255;             // rosso
    dati[n + i] = pixel[i * 4 + 1] / 255;     // verde
    dati[2 * n + i] = pixel[i * 4 + 2] / 255; // blu
  }
  return dati;
}

// softmax: voti → {nome: probabilità}, probabilità che sommano a 1
function softmaxNomi(voti, nomi) {
  const massimo = Math.max(...voti);
  const esponenziali = voti.map((v) => Math.exp(v - massimo));
  const totale = esponenziali.reduce((s, x) => s + x, 0);
  const prob = {};
  nomi.forEach((nome, i) => (prob[nome] = esponenziali[i] / totale)); // come zip() in Python
  return prob;
}

// foto (Blob) → { categorie: {categoria: probabilità}, maniche: {maniche: probabilità} o null }.
// Le categorie sono quelle che la CNN conosce (tutte tranne i cappotti).
// La CNN ha due "teste" (due uscite): categoria e maniche. Un modello vecchio ha solo la prima.
async function probCnn(foto) {
  const { ort, sessione, info } = await caricaCnn();
  const dati = await fotoPerCnn(foto, info.lato);
  // Un "tensore" con forma (1, 3, 128, 128): 1 foto, 3 colori, 128×128 pixel
  const ingresso = new ort.Tensor("float32", dati, [1, 3, info.lato, info.lato]);
  const uscita = await sessione.run({ foto: ingresso }); // i nomi li ho scelti nell'export ONNX
  return {
    categorie: softmaxNomi(Array.from(uscita.voti.data), info.categorie),
    maniche: uscita.voti_maniche ? softmaxNomi(Array.from(uscita.voti_maniche.data), info.maniche) : null,
  };
}
